// Bring one specific Chrome instance's window to the front (macOS).
// Gets picked over the other Chrome-for-Testing instances by pid.
// Usage: swift scripts/raise-window.swift <pid>
import Cocoa
import ApplicationServices

guard CommandLine.arguments.count > 1, let pid = Int32(CommandLine.arguments[1]),
      let app = NSRunningApplication(processIdentifier: pid) else { exit(1) }
app.activate(options: [.activateAllWindows])
let ax = AXUIElementCreateApplication(pid)
AXUIElementSetAttributeValue(ax, kAXFrontmostAttribute as CFString, kCFBooleanTrue)
var v: CFTypeRef?
if AXUIElementCopyAttributeValue(ax, kAXWindowsAttribute as CFString, &v) == .success,
   let ws = v as? [AXUIElement], let w = ws.first {
  AXUIElementPerformAction(w, kAXRaiseAction as CFString)
}
