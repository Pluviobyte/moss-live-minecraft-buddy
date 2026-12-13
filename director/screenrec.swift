// screenrec <out.mov> [最长秒数]   全屏录制主显示器，连同系统声音（游戏音效、Moss 的声音、注入的台词）一起录。
// 收到 SIGINT/SIGTERM 收尾。鼠标不录。开录的墙钟时间写到同名 .json，方便和导演记录对时间。
// 第二版：不用 SCRecordingOutput（停录时会把系统录屏服务弄崩、文件损坏），改成自己用 AVAssetWriter 写，
// 每 2 秒落一个片段，中途意外退出也能保住已录的部分。
// 编译：swiftc -O screenrec.swift -o mossrec（旧名 screenrec 那个文件被系统录屏服务拉黑了，换名后正常）
import Foundation
import ScreenCaptureKit
import AVFoundation
import AppKit

let app = NSApplication.shared; app.setActivationPolicy(.prohibited)
let a = CommandLine.arguments
guard a.count > 1 else { print("用法：screenrec <out.mov> [最长秒数]"); exit(1) }
let out = URL(fileURLWithPath: a[1])
let maxSecs = a.count > 2 ? Double(a[2])! : 7200

final class Rec: NSObject, SCStreamDelegate, SCStreamOutput {
  var stream: SCStream!
  var writer: AVAssetWriter!
  var vIn: AVAssetWriterInput!
  var aIn: AVAssetWriterInput!
  var started = false, finishing = false
  var startPTS = CMTime.zero
  var frames = 0
  let q = DispatchQueue(label: "w")

  func run() async throws {
    let c = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
    guard let d = c.displays.first(where: { $0.displayID == CGMainDisplayID() }) ?? c.displays.first else { print("没有显示器"); exit(2) }
    let f = SCContentFilter(display: d, excludingWindows: [])
    let cfg = SCStreamConfiguration()
    let scale = Double(f.pointPixelScale)
    cfg.width = Int(Double(d.width) * scale) / 2 * 2; cfg.height = Int(Double(d.height) * scale) / 2 * 2
    cfg.minimumFrameInterval = CMTime(value: 1, timescale: 60)
    cfg.showsCursor = false
    cfg.capturesAudio = true; cfg.sampleRate = 48000; cfg.channelCount = 2
    cfg.excludesCurrentProcessAudio = true
    cfg.queueDepth = 8

    try? FileManager.default.removeItem(at: out)
    writer = try AVAssetWriter(outputURL: out, fileType: .mov)
    writer.movieFragmentInterval = CMTime(value: 2, timescale: 1)
    vIn = AVAssetWriterInput(mediaType: .video, outputSettings: [
      AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: cfg.width, AVVideoHeightKey: cfg.height,
      AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 40_000_000, AVVideoExpectedSourceFrameRateKey: 60,
                                        AVVideoMaxKeyFrameIntervalKey: 120, AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel]])
    vIn.expectsMediaDataInRealTime = true
    aIn = AVAssetWriterInput(mediaType: .audio, outputSettings: [
      AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 48000, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 192_000])
    aIn.expectsMediaDataInRealTime = true
    writer.add(vIn); writer.add(aIn)
    guard writer.startWriting() else { print("写文件失败", writer.error as Any); exit(3) }

    stream = SCStream(filter: f, configuration: cfg, delegate: self)
    try stream.addStreamOutput(self, type: .screen, sampleHandlerQueue: q)
    try stream.addStreamOutput(self, type: .audio, sampleHandlerQueue: q)
    try await stream.startCapture()
    print("开录 \(cfg.width)x\(cfg.height)"); fflush(stdout)
  }

  func stream(_ s: SCStream, didOutputSampleBuffer b: CMSampleBuffer, of t: SCStreamOutputType) {
    guard !finishing, b.isValid else { return }
    if t == .screen {
      // 只要完整帧（画面没变时系统会发空帧）
      guard let arr = CMSampleBufferGetSampleAttachmentsArray(b, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]],
            let raw = arr.first?[.status] as? Int, SCFrameStatus(rawValue: raw) == .complete else { return }
      if !started {
        startPTS = b.presentationTimeStamp
        writer.startSession(atSourceTime: startPTS); started = true
        try? "{\"t0\":\(Date().timeIntervalSince1970)}".write(to: out.deletingPathExtension().appendingPathExtension("json"), atomically: true, encoding: .utf8)
      }
      if vIn.isReadyForMoreMediaData { vIn.append(b); frames += 1 }
    } else if t == .audio {
      guard started, b.presentationTimeStamp >= startPTS else { return }
      if aIn.isReadyForMoreMediaData { aIn.append(b) }
    }
  }
  func stream(_ s: SCStream, didStopWithError e: Error) { print("中断", e); fflush(stdout); Task { await finish() } }

  func finish() async {
    if finishing { return }
    if !started { print("没录到画面"); exit(4) }
    try? await stream?.stopCapture()
    q.sync { finishing = true }
    vIn.markAsFinished(); aIn.markAsFinished()
    await writer.finishWriting()
    print(writer.status == .completed ? "已保存 \(out.path) 共 \(frames) 帧" : "保存出错 \(String(describing: writer.error))"); fflush(stdout)
    exit(0)
  }
}
let r = Rec()
signal(SIGINT, SIG_IGN); signal(SIGTERM, SIG_IGN)
let src = DispatchSource.makeSignalSource(signal: SIGINT, queue: .main)
src.setEventHandler { Task { await r.finish() } }; src.resume()
let src2 = DispatchSource.makeSignalSource(signal: SIGTERM, queue: .main)
src2.setEventHandler { Task { await r.finish() } }; src2.resume()
Task {
  do { try await r.run(); try await Task.sleep(nanoseconds: UInt64(maxSecs * 1e9)); await r.finish() }
  catch { print("ERR", error); exit(1) }
}
RunLoop.main.run()
