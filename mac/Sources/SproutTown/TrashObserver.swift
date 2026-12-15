import CoreServices
import Foundation

/// Read-only watch of the Trash folders. Items that newly appear are reported as (kind, tier) only;
/// names and paths are never kept, and the in-memory baseline holds device/inode pairs.
/// Items already in the Trash at start, and items put back from it, never count.
public final class TrashObserver {
    struct FileKey: Hashable {
        let device: UInt64
        let inode: UInt64
    }

    private let directories: [URL]
    private let onNew: ([TownState.Item]) -> Void
    private var known: Set<FileKey> = []
    private var stream: FSEventStreamRef?

    /// ~/.Trash plus the current user's .Trashes folder on each mounted volume.
    public static var defaultDirectories: [URL] {
        let volumes = FileManager.default.mountedVolumeURLs(includingResourceValuesForKeys: nil, options: [.skipHiddenVolumes]) ?? []
        return [FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".Trash")]
            + volumes.filter { $0.path != "/" }.map { $0.appendingPathComponent(".Trashes/\(getuid())") }
    }

    public init(directories: [URL] = TrashObserver.defaultDirectories, onNew: @escaping ([TownState.Item]) -> Void) {
        self.directories = directories
        self.onNew = onNew
    }

    deinit { stop() }

    /// Takes the baseline and starts FSEvents. false when the first (home) Trash can't be listed,
    /// which without Full Disk Access is the normal case.
    @discardableResult
    public func start() -> Bool {
        stop()
        guard let snapshot = snapshot() else { return false }
        known = Set(snapshot.keys)
        var context = FSEventStreamContext(version: 0, info: Unmanaged.passUnretained(self).toOpaque(), retain: nil, release: nil, copyDescription: nil)
        let paths = directories.map(\.path).filter { FileManager.default.fileExists(atPath: $0) } as CFArray
        // 1s latency groups one Finder "Move to Trash" into a single rescan, i.e. one cleanup job.
        stream = FSEventStreamCreate(nil, { _, info, _, _, _, _ in
            Unmanaged<TrashObserver>.fromOpaque(info!).takeUnretainedValue().rescan()
        }, &context, paths, FSEventStreamEventId(kFSEventStreamEventIdSinceNow), 1.0, FSEventStreamCreateFlags(kFSEventStreamCreateFlagNone))
        guard let stream else { return false }
        FSEventStreamSetDispatchQueue(stream, .main)
        FSEventStreamStart(stream)
        return true
    }

    public func stop() {
        guard let stream else { return }
        FSEventStreamStop(stream)
        FSEventStreamInvalidate(stream)
        FSEventStreamRelease(stream)
        self.stream = nil
    }

    /// Reports regular files that weren't there last time. Folders, packages and links don't count (§2.2).
    func rescan() {
        guard let snapshot = snapshot() else { return }
        let items = snapshot.filter { !known.contains($0.key) }.compactMap(\.value)
        known = Set(snapshot.keys)
        if !items.isEmpty { onNew(items) }
    }

    private func snapshot() -> [FileKey: TownState.Item?]? {
        let keys: Set<URLResourceKey> = [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey, .contentTypeKey]
        var out: [FileKey: TownState.Item?] = [:]
        for (i, dir) in directories.enumerated() {
            guard let urls = try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: Array(keys), options: [.skipsHiddenFiles]) else {
                if i == 0 { return nil }
                continue
            }
            for url in urls {
                var st = stat()
                guard lstat(url.path, &st) == 0 else { continue }
                let v = try? url.resourceValues(forKeys: keys)
                let regular = v?.isRegularFile == true && v?.isSymbolicLink != true
                let name = url.lastPathComponent
                // updateValue keeps non-countable entries (nil) in the baseline instead of dropping the key.
                out.updateValue(regular ? TownState.Item(Classifier.kind(contentType: v?.contentType, fileName: name),
                                                         Tier(bytes: Int64(v?.fileSize ?? 0))) : nil,
                                forKey: FileKey(device: UInt64(st.st_dev), inode: UInt64(st.st_ino)))
            }
        }
        return out
    }
}
