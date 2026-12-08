// Turns JPEG frames into an H.264 MP4 with the Mac's own encoder.
//   clipwriter out.mp4 width height fps  <  (UInt32 little-endian length + JPEG bytes)*
import AVFoundation
import CoreGraphics
import Foundation
import ImageIO

func fail(_ m: String) -> Never {
    FileHandle.standardError.write((m + "\n").data(using: .utf8)!)
    exit(1)
}

let a = CommandLine.arguments
guard a.count == 5, let w = Int(a[2]), let h = Int(a[3]), let fps = Int32(a[4]), w > 0, h > 0, fps > 0 else { fail("usage: clipwriter out.mp4 width height fps") }
let writer: AVAssetWriter
do { writer = try AVAssetWriter(outputURL: URL(fileURLWithPath: a[1]), fileType: .mp4) } catch { fail("\(error)") }
writer.shouldOptimizeForNetworkUse = true
let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
    AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: w, AVVideoHeightKey: h,
    AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 9_000_000, AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel],
    AVVideoColorPropertiesKey: [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
                                AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
                                AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2],
])
input.expectsMediaDataInRealTime = false
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferWidthKey as String: w, kCVPixelBufferHeightKey as String: h,
])
writer.add(input)
guard writer.startWriting() else { fail("\(String(describing: writer.error))") }
writer.startSession(atSourceTime: .zero)

let stdin = FileHandle.standardInput
func read(_ n: Int) -> Data? {
    var d = Data()
    while d.count < n {
        guard let more = try? stdin.read(upToCount: n - d.count), !more.isEmpty else { return nil }
        d.append(more)
    }
    return d
}

var frame: Int64 = 0
while let head = read(4) {
    let n = head.enumerated().reduce(0) { $0 + Int($1.element) << (8 * $1.offset) }
    guard n > 0, n < 20_000_000, let jpeg = read(n) else { fail("bad frame") }
    autoreleasepool {
        guard let src = CGImageSourceCreateWithData(jpeg as CFData, nil), let img = CGImageSourceCreateImageAtIndex(src, 0, nil) else { fail("frame \(frame) isn't a picture") }
        while !input.isReadyForMoreMediaData { if writer.status == .failed { fail("\(String(describing: writer.error))") }; usleep(1000) }
        var buf: CVPixelBuffer?
        CVPixelBufferPoolCreatePixelBuffer(nil, adaptor.pixelBufferPool!, &buf)
        guard let pb = buf else { fail("out of memory") }
        CVPixelBufferLockBaseAddress(pb, [])
        let ctx = CGContext(data: CVPixelBufferGetBaseAddress(pb), width: w, height: h, bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(pb),
                            space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
        ctx.draw(img, in: CGRect(x: 0, y: 0, width: w, height: h))
        CVPixelBufferUnlockBaseAddress(pb, [])
        if !adaptor.append(pb, withPresentationTime: CMTime(value: frame, timescale: fps)) { fail("\(String(describing: writer.error))") }
    }
    frame += 1
}
guard frame > 0 else { fail("no frames") }
input.markAsFinished()
let done = DispatchSemaphore(value: 0)
writer.finishWriting { done.signal() }
done.wait()
if writer.status != .completed { fail("\(String(describing: writer.error))") }
print(frame)
