import Capacitor
import Foundation

final class TallyController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(TallyStorage())
        bridge?.registerPluginInstance(TallyShare())
        bridge?.registerPluginInstance(TallyReceipt())
    }
}

@objc(TallyStorage)
final class TallyStorage: CAPPlugin, CAPBridgedPlugin {
    let identifier = "TallyStorage"
    let jsName = "TallyStorage"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "write", returnType: CAPPluginReturnPromise)
    ]

    private static let queue = DispatchQueue(label: "io.github.pengfanz.tally.storage")

    private static func file() throws -> URL {
        let folder = try FileManager.default.url(for: .applicationSupportDirectory,
                                                 in: .userDomainMask, appropriateFor: nil, create: true)
        return folder.appendingPathComponent("Tally-v1.json")
    }

    @objc func read(_ call: CAPPluginCall) {
        Self.queue.async {
            do {
                let text = try String(contentsOf: Self.file(), encoding: .utf8)
                call.resolve(["snapshot": text])
            } catch CocoaError.fileReadNoSuchFile {
                call.resolve(["snapshot": NSNull()])
            } catch {
                call.reject("Cannot read the local activity file")
            }
        }
    }

    @objc func write(_ call: CAPPluginCall) {
        guard let text = call.getString("snapshot") else {
            return call.reject("Missing activity snapshot")
        }
        Self.queue.async {
            do {
                try Data(text.utf8).write(to: Self.file(), options: [.atomic, .completeFileProtection])
                call.resolve()
            } catch {
                call.reject("Cannot save the local activity file")
            }
        }
    }
}
