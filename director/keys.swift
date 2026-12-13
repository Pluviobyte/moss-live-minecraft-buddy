// keys：给最前面的游戏窗口发键盘和鼠标（只在游戏在最前面时才发，防止打到别的软件里）。
// 用法（GAME_PID 环境变量 = 游戏进程号）：
//   keys down w | up w | tap f5 | hold w 2.5        按下 / 松开 / 点一下 / 按住几秒
//   keys look dx dy [毫秒]                          转视角（鼠标相对移动，分成小步，平滑）
//   keys click [left|right] [按住秒数]              鼠标点击（攻击 / 使用）
//   keys ime [输入法ID]                             不带参数：打印当前输入法 ID 并切到英文 ABC；带参数：切回该输入法
// 编译：swiftc -O keys.swift -o keys
import Foundation
import AppKit
import CoreGraphics
import Carbon

let codes: [String: CGKeyCode] = [
  "a": 0, "s": 1, "d": 2, "f": 3, "h": 4, "g": 5, "z": 6, "x": 7, "c": 8, "v": 9, "b": 11, "q": 12, "w": 13, "e": 14, "r": 15,
  "y": 16, "t": 17, "1": 18, "2": 19, "3": 20, "4": 21, "6": 22, "5": 23, "9": 25, "7": 26, "8": 28, "0": 29, "o": 31, "u": 32,
  "i": 34, "p": 35, "l": 37, "j": 38, "k": 40, "n": 45, "m": 46, "tab": 48, "space": 49, "esc": 53, "shift": 56, "ctrl": 59,
  "f1": 122, "f2": 120, "f3": 99, "f5": 96, "return": 36, "slash": 44, "t_": 17,
]
let args = Array(CommandLine.arguments.dropFirst())
guard let cmd = args.first else { print("用法见文件头"); exit(1) }
let gamePid = Int32(ProcessInfo.processInfo.environment["GAME_PID"] ?? "") ?? -1
func gameInFront() -> Bool { NSWorkspace.shared.frontmostApplication?.processIdentifier == gamePid }
if cmd == "ime" {
  let cur = TISCopyCurrentKeyboardInputSource().takeRetainedValue()
  let curId = Unmanaged<CFString>.fromOpaque(TISGetInputSourceProperty(cur, kTISPropertyInputSourceID)).takeUnretainedValue() as String
  let want = args.count > 1 ? args[1] : "com.apple.keylayout.ABC"
  let list = TISCreateInputSourceList([kTISPropertyInputSourceID: want] as CFDictionary, false).takeRetainedValue() as! [TISInputSource]
  if let s = list.first { TISSelectInputSource(s) }
  print(curId); exit(0)
}
guard gameInFront() else { print("游戏不在最前面，没发"); exit(2) }
let src = CGEventSource(stateID: .hidSystemState)
func key(_ k: String, _ down: Bool) {
  guard let c = codes[k] else { print("不认识的键", k); exit(1) }
  let e = CGEvent(keyboardEventSource: src, virtualKey: c, keyDown: down)
  if k == "shift" { e?.type = .flagsChanged; e?.flags = down ? .maskShift : [] }
  e?.post(tap: .cghidEventTap)
}
func sleep(_ s: Double) { usleep(useconds_t(max(0, s) * 1_000_000)) }
func mousePos() -> CGPoint { CGEvent(source: nil)?.location ?? .zero }

switch cmd {
case "down": key(args[1], true)
case "up": key(args[1], false)
case "tap": key(args[1], true); sleep(0.06); key(args[1], false)
case "hold": key(args[1], true); sleep(Double(args[2]) ?? 1); key(args[1], false)
case "look":
  let dx = Double(args[1]) ?? 0, dy = Double(args.count > 2 ? args[2] : "0") ?? 0
  let ms = Double(args.count > 3 ? args[3] : "400") ?? 400
  let n = max(1, Int(ms / 8))
  var sx = 0.0, sy = 0.0
  for i in 1...n {
    if !gameInFront() { break }
    // 缓入缓出
    let t = Double(i) / Double(n), e = t < 0.5 ? 2 * t * t : 1 - pow(-2 * t + 2, 2) / 2
    let tx = (dx * e).rounded(), ty = (dy * e).rounded()
    let ix = Int64(tx - sx), iy = Int64(ty - sy); sx = tx; sy = ty
    if ix != 0 || iy != 0 {
      let ev = CGEvent(mouseEventSource: src, mouseType: .mouseMoved, mouseCursorPosition: mousePos(), mouseButton: .left)
      ev?.setIntegerValueField(.mouseEventDeltaX, value: ix)
      ev?.setIntegerValueField(.mouseEventDeltaY, value: iy)
      ev?.post(tap: .cghidEventTap)
    }
    sleep(0.008)
  }
case "click":
  let right = args.count > 1 && args[1] == "right"
  let hold = Double(args.count > 2 ? args[2] : "0.05") ?? 0.05
  let p = mousePos()
  CGEvent(mouseEventSource: src, mouseType: right ? .rightMouseDown : .leftMouseDown, mouseCursorPosition: p, mouseButton: right ? .right : .left)?.post(tap: .cghidEventTap)
  sleep(hold)
  CGEvent(mouseEventSource: src, mouseType: right ? .rightMouseUp : .leftMouseUp, mouseCursorPosition: p, mouseButton: right ? .right : .left)?.post(tap: .cghidEventTap)
default: print("不认识的命令", cmd); exit(1)
}
