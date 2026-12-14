import ExpoModulesCore
import Photos

// Read-only by contract: never call PHPhotoLibrary.performChanges or PHAssetChangeRequest here (deletion is blocked).
public class SproutPhotoStatusModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SproutPhotoStatus")

    // Reads the current status without prompting the user.
    Function("getAuthorizationStatus") { () -> String in
      switch PHPhotoLibrary.authorizationStatus(for: .readWrite) {
      case .notDetermined: return "notDetermined"
      case .restricted: return "restricted"
      case .denied: return "denied"
      case .authorized: return "authorized"
      case .limited: return "limited"
      @unknown default: return "unknown"
      }
    }

    Function("isAppGroupAvailable") { (groupId: String) -> Bool in
      FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: groupId) != nil
    }
  }
}
