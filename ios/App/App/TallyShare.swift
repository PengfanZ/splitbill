import Capacitor
import UIKit

@objc(TallyShare)
final class TallyShare: CAPPlugin, CAPBridgedPlugin {
    let identifier = "TallyShare"
    let jsName = "TallyShare"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "sharePNG", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shareCSV", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shareLink", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "copyLink", returnType: CAPPluginReturnPromise)
    ]

    @objc func sharePNG(_ call: CAPPluginCall) {
        guard let base64 = call.getString("base64"), let data = Data(base64Encoded: base64),
              data.starts(with: [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]) else {
            return call.reject("Invalid image")
        }
        shareFile(call, data: data, name: "Tally.png")
    }

    @objc func shareCSV(_ call: CAPPluginCall) {
        guard let text = call.getString("csv"), let name = call.getString("filename"),
              name.hasSuffix(".csv"), !name.contains("/") else {
            return call.reject("Invalid spreadsheet")
        }
        // Blob.text() removes the UTF-8 marker used by spreadsheet apps.
        shareFile(call, data: Data(("\u{FEFF}" + text).utf8),
                  name: name.utf8.count <= 240 ? name : "Tally.csv")
    }

    private func shareFile(_ call: CAPPluginCall, data: Data, name: String) {
        let folder = FileManager.default.temporaryDirectory
            .appendingPathComponent(UUID().uuidString, isDirectory: true)
        let file = folder.appendingPathComponent(name)
        let cleanup: () -> Void = { try? FileManager.default.removeItem(at: folder) }
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false,
                                                    attributes: [.protectionKey: FileProtectionType.complete])
            try data.write(to: file, options: [.atomic, .completeFileProtection])
        } catch {
            cleanup()
            return call.reject("Failed to prepare share file")
        }
        present(call, item: file, cleanup: cleanup)
    }

    private func invite(_ call: CAPPluginCall) -> URL? {
        guard let raw = call.getString("url"), let url = URL(string: raw),
              url.scheme == "https", url.host != nil, url.fragment?.hasPrefix("live=") == true else {
            call.reject("Invalid invite")
            return nil
        }
        return url
    }

    @objc func shareLink(_ call: CAPPluginCall) {
        guard let url = invite(call) else { return }
        present(call, item: url)
    }

    @objc func copyLink(_ call: CAPPluginCall) {
        guard let url = invite(call) else { return }
        DispatchQueue.main.async {
            UIPasteboard.general.string = url.absoluteString
            call.resolve()
        }
    }

    private func present(_ call: CAPPluginCall, item: URL, cleanup: @escaping () -> Void = {}) {
        DispatchQueue.main.async { [weak self] in
            guard let parent = self?.bridge?.viewController, parent.view.window != nil,
                  parent.presentedViewController == nil else {
                cleanup()
                return call.reject("Share unavailable")
            }
            let sheet = UIActivityViewController(activityItems: [item], applicationActivities: nil)
            sheet.completionWithItemsHandler = { _, completed, _, error in
                cleanup()
                if error != nil { return call.reject("Share failed") }
                call.resolve(["completed": completed])
            }
            if let pop = sheet.popoverPresentationController {
                let bounds = parent.view.bounds
                pop.sourceView = parent.view
                pop.sourceRect = CGRect(x: bounds.midX, y: bounds.midY, width: 0, height: 0)
                pop.permittedArrowDirections = []
            }
            parent.present(sheet, animated: true)
        }
    }
}
