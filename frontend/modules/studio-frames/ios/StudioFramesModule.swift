import AVFoundation
import ExpoCamera
import ExpoModulesCore

public class StudioFramesModule: Module {
  private var sampler: Sampler?
  private weak var camera: CameraView?

  public func definition() -> ModuleDefinition {
    Name("StudioFrames")

    AsyncFunction("sample") { (tag: Int) -> [Int]? in
      guard let view = self.appContext?.findView(withTag: tag, ofType: CameraView.self) else {
        return nil
      }
      if self.camera !== view {
        self.detach()
        self.camera = view
        let sampler = Sampler()
        self.sampler = sampler
        view.sessionQueue.async { [weak view] in
          guard let session = view?.session, session.canAddOutput(sampler.output) else { return }
          session.addOutput(sampler.output)
          sampler.output.connection(with: .video)?.videoOrientation = .portrait
        }
      }
      return self.sampler?.take()
    }.runOnQueue(.main)

    AsyncFunction("stop") {
      self.detach()
    }.runOnQueue(.main)
  }

  private func detach() {
    if let camera, let output = sampler?.output {
      camera.sessionQueue.async { [weak camera] in
        guard let session = camera?.session, session.outputs.contains(output) else { return }
        session.removeOutput(output)
      }
    }
    camera = nil
    sampler = nil
  }
}

private final class Sampler: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
  let output = AVCaptureVideoDataOutput()
  private let queue = DispatchQueue(label: "studio.frames")
  private var latest: [Int]?
  private var timestamp = 0.0

  override init() {
    super.init()
    output.alwaysDiscardsLateVideoFrames = true
    output.videoSettings = [
      kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarFullRange
    ]
    output.setSampleBufferDelegate(self, queue: queue)
  }

  func take() -> [Int]? {
    queue.sync {
      defer { latest = nil }
      return ProcessInfo.processInfo.systemUptime - timestamp < 0.25 ? latest : nil
    }
  }

  func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer,
                     from connection: AVCaptureConnection) {
    let now = ProcessInfo.processInfo.systemUptime
    guard now - timestamp >= 0.15,
          let buffer = CMSampleBufferGetImageBuffer(sampleBuffer),
          CVPixelBufferLockBaseAddress(buffer, .readOnly) == kCVReturnSuccess else { return }
    defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
    guard let plane = CVPixelBufferGetBaseAddressOfPlane(buffer, 0) else { return }
    let stride = CVPixelBufferGetBytesPerRowOfPlane(buffer, 0)
    let width = Double(CVPixelBufferGetWidthOfPlane(buffer, 0))
    let height = Double(CVPixelBufferGetHeightOfPlane(buffer, 0))
    let scale = min(width / 48, height / 64)
    let pixels = plane.assumingMemoryBound(to: UInt8.self)
    latest = (0..<3072).map { i in
      let x = Int(width / 2 + (Double(i % 48) - 23.5) * scale)
      let y = Int(height / 2 + (Double(i / 48) - 31.5) * scale)
      return Int(pixels[y * stride + x])
    }
    timestamp = now
  }
}
