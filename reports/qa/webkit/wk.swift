// SPDX-FileCopyrightText: 2024-2026 Zach Gastley
// SPDX-License-Identifier: AGPL-3.0-only
// Runs the page in WebKit, which every iPhone browser uses, and measures its sound thread.
// swiftc -O reports/qa/webkit/wk.swift -o wk && ./wk http://localhost:18093/ 430x900 reports/qa/webkit/long.txt
// Needs a test build (make site-test).
import Cocoa
import WebKit
import Darwin
// wk URL WxH stepsfile : runs steps in WebKit. A step is JS, or "cpu label secs".
var tb = mach_timebase_info_data_t(); mach_timebase_info(&tb)
let args = CommandLine.arguments
let size = args[2].split(separator: "x").map { Double($0)! }
struct TI { }
func threads(_ pid: pid_t) -> [String: Double] {
  var ids = [UInt64](repeating: 0, count: 512)
  let n = proc_pidinfo(pid, 6, 0, &ids, Int32(512 * 8)) / 8
  var out: [String: Double] = [:]
  for i in 0..<Int(max(0, n)) {
    var t = proc_threadinfo()
    if proc_pidinfo(pid, 5, ids[i], &t, Int32(MemoryLayout<proc_threadinfo>.size)) <= 0 { continue }
    let name = withUnsafeBytes(of: &t.pth_name) { String(cString: $0.bindMemory(to: CChar.self).baseAddress!) }
    out["\(name.isEmpty ? "main/unnamed" : name)", default: 0] += Double(t.pth_user_time + t.pth_system_time)
  }
  return out
}
func work(_ pid: pid_t) -> (Double, Double, Double) {
  var r = rusage_info_v4()
  let ok = withUnsafeMutablePointer(to: &r) { $0.withMemoryRebound(to: rusage_info_t?.self, capacity: 1) { proc_pid_rusage(pid, RUSAGE_INFO_V4, $0) } }
  return ok == 0 ? (Double(r.ri_instructions), Double(r.ri_cycles), Double(r.ri_user_time + r.ri_system_time) * Double(tb.numer) / Double(tb.denom) / 1e9) : (0, 0, 1)
}
class D: NSObject, NSApplicationDelegate, WKNavigationDelegate {
  var w: NSWindow!, v: WKWebView!
  func applicationDidFinishLaunching(_ n: Notification) {
    let c = WKWebViewConfiguration()
    c.websiteDataStore = .nonPersistent()
    c.mediaTypesRequiringUserActionForPlayback = []
    v = WKWebView(frame: NSRect(x: 0, y: 0, width: size[0], height: size[1]), configuration: c)
    let s = NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")
    if v.responds(to: s) { typealias F = @convention(c) (AnyObject, Selector, Bool) -> Void; unsafeBitCast(v.method(for: s), to: F.self)(v, s, false) }
    v.navigationDelegate = self
    w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: size[0], height: size[1]), styleMask: [.borderless], backing: .buffered, defer: false)
    w.contentView = v; w.alphaValue = 0.01; w.ignoresMouseEvents = true; w.orderBack(nil)
    v.load(URLRequest(url: URL(string: args[1])!))
    let steps = try! String(contentsOfFile: args[3], encoding: .utf8).components(separatedBy: "\n---\n")
    Task { @MainActor in
      try? await Task.sleep(nanoseconds: 3_000_000_000)
      for st in steps {
        let p = st.trimmingCharacters(in: .whitespacesAndNewlines)
        if p.hasPrefix("cpu ") {
          let a = p.split(separator: " ", maxSplits: 2).map(String.init)
          let secs = Double(a[1])!
          let pid = pid_t((v.value(forKey: "_webProcessIdentifier") as! NSNumber).int32Value)
          let c0 = try? await v.callAsyncJavaScript("return platform.debug.synth?platform.debug.synth.ctx.currentTime:0", contentWorld: .page) as? Double
          let t0 = Date(), b = threads(pid), w0 = work(pid)
          try? await Task.sleep(nanoseconds: UInt64(secs * 1e9))
          let w1 = work(pid), e = threads(pid), dt = Date().timeIntervalSince(t0)
          let c1 = try? await v.callAsyncJavaScript("return platform.debug.synth?platform.debug.synth.ctx.currentTime:0", contentWorld: .page) as? Double
          var r: [(String, Double)] = []
          for (k, x) in e { r.append((k, (x - (b[k] ?? 0)))) }
          r.sort { $0.1 > $1.1 }
          let unit = CPUUnit
          print(a[2].padding(toLength: 34, withPad: " ", startingAt: 0), "clock", String(format: "%.3f", ((c1 ?? 0) - (c0 ?? 0)) / dt), String(format: "%.2f G instr/s at %.1f GHz", (w1.0 - w0.0) / dt / 1e9, (w1.1 - w0.1) / max(0.001, w1.2 - w0.2) / 1e9), r.prefix(2).map { "\($0.0) \(Int(($0.1 * unit / dt * 100).rounded()))%" }.joined(separator: " | "))
        } else {
          do { let x = try await v.callAsyncJavaScript(p, contentWorld: .page); if let x = x, !(x is NSNull) { print("  >", x) } } catch { print("  ERR", (error as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? error) }
        }
        fflush(stdout)
      }
      exit(0)
    }
  }
}
let CPUUnit = 1e-9
let act = ProcessInfo.processInfo.beginActivity(options: [.userInitiated, .latencyCritical], reason: "test")
let app = NSApplication.shared; app.setActivationPolicy(.accessory)
let d = D(); app.delegate = d; app.run()
