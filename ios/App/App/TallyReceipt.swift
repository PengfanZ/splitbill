import AVFoundation
import Capacitor
import ImageIO
import PhotosUI
import UIKit
import UniformTypeIdentifiers

@objc(TallyReceipt)
final class TallyReceipt: CAPPlugin, CAPBridgedPlugin {

    let identifier = "TallyReceipt"
    let jsName = "TallyReceipt"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pick", returnType: CAPPluginReturnPromise)
    ]

    // Only the main queue owns picker presentation and the pending call.
    private var activeCall: CAPPluginCall?

    @objc func pick(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.activeCall == nil else {
                return call.reject("Another picker is open", "UNAVAILABLE")
            }
            self.activeCall = call
            switch call.getString("source") {
            case "camera": self.startCamera()
            case "library": self.startLibrary()
            default: self.finish { $0.reject("Invalid source", "INVALID") }
            }
        }
    }

    private func finish(_ body: @escaping (CAPPluginCall) -> Void) {
        DispatchQueue.main.async {
            guard let call = self.activeCall else { return }
            self.activeCall = nil
            body(call)
        }
    }

    private func show(_ picker: UIViewController) {
        guard let parent = bridge?.viewController, parent.view.window != nil,
              parent.presentedViewController == nil else {
            return finish { $0.reject("Picker unavailable", "UNAVAILABLE") }
        }
        picker.modalPresentationStyle = .fullScreen
        parent.present(picker, animated: true)
    }

    private func startCamera() {
        guard UIImagePickerController.isSourceTypeAvailable(.camera) else {
            finish { $0.reject("Camera is not available on this device", "UNAVAILABLE") }
            return
        }
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized:
            showCamera()
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .video) { [weak self] granted in
                DispatchQueue.main.async {
                    if granted { self?.showCamera() }
                    else { self?.finish { $0.reject("Camera permission denied", "DENIED") } }
                }
            }
        case .denied, .restricted:
            finish { $0.reject("Camera permission denied", "DENIED") }
        @unknown default:
            finish { $0.reject("Camera permission status unknown", "UNAVAILABLE") }
        }
    }

    private func showCamera() {
        let picker = UIImagePickerController()
        picker.sourceType = .camera
        picker.mediaTypes = [UTType.image.identifier]
        picker.delegate = self
        show(picker)
    }

    private func startLibrary() {
        var cfg = PHPickerConfiguration()   // no broad library-access request
        cfg.selectionLimit = 1
        cfg.filter = .images
        let picker = PHPickerViewController(configuration: cfg)
        picker.delegate = self
        show(picker)
    }

    private static let maxLongEdge = 2048

    // Draw just the oriented pixels into a new bitmap. Never forward the
    // original file, its metadata, or a JPEG larger than the API accepts.
    private func encode(_ image: UIImage) {
        let longest = max(image.size.width, image.size.height)
        guard longest > 0 else { return invalidImage() }
        let scale = min(1, CGFloat(Self.maxLongEdge) / longest)
        let size = CGSize(width: max(1, floor(image.size.width * scale)),
                          height: max(1, floor(image.size.height * scale)))
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        format.preferredRange = .standard
        let rendered = UIGraphicsImageRenderer(size: size, format: format).image { context in
            let bounds = CGRect(origin: .zero, size: size)
            UIColor.white.setFill()
            context.fill(bounds)
            image.draw(in: bounds)
        }
        for quality: CGFloat in [0.82, 0.70, 0.55, 0.40] {
            if let data = rendered.jpegData(compressionQuality: quality), data.count <= 3 * 1024 * 1024 {
                let encoded = data.base64EncodedString()
                finish { $0.resolve(["dataUrl": "data:image/jpeg;base64," + encoded,
                                     "width": Int(size.width), "height": Int(size.height)]) }
                return
            }
        }
        invalidImage()
    }

    private func invalidImage() {
        finish { $0.reject("Cannot prepare image", "INVALID") }
    }
}

extension TallyReceipt: PHPickerViewControllerDelegate {

    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)

        guard let item = results.first?.itemProvider else {
            finish { $0.resolve(["cancelled": true]) }
            return
        }
        guard item.hasItemConformingToTypeIdentifier(UTType.image.identifier) else {
            finish { $0.reject("Selected item is not a supported image", "INVALID") }
            return
        }

        // The provider grants access to this URL only during the callback.
        // Decode a thumbnail directly instead of loading the whole original.
        item.loadFileRepresentation(forTypeIdentifier: UTType.image.identifier) { [weak self] url, error in
            guard let self else { return }
            let options: [CFString: Any] = [
                kCGImageSourceCreateThumbnailFromImageAlways: true,
                kCGImageSourceCreateThumbnailWithTransform: true,
                kCGImageSourceThumbnailMaxPixelSize: Self.maxLongEdge
            ]
            guard error == nil, let url,
                  let source = CGImageSourceCreateWithURL(url as CFURL, nil),
                  let thumbnail = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
            else { return self.invalidImage() }
            self.encode(UIImage(cgImage: thumbnail))
        }
    }
}

extension TallyReceipt: UIImagePickerControllerDelegate, UINavigationControllerDelegate {

    func imagePickerController(
        _ picker: UIImagePickerController,
        didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]
    ) {
        picker.dismiss(animated: true)

        guard let image = info[.originalImage] as? UIImage else { return invalidImage() }
        DispatchQueue.global(qos: .userInitiated).async { self.encode(image) }
    }

    func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
        picker.dismiss(animated: true)
        finish { $0.resolve(["cancelled": true]) }
    }
}
