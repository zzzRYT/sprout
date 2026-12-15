import CoreServices
import Foundation

/// Read-only watch of the Trash folders. Top-level entries that newly appear are reported as (kind, tier) only;
/// names and paths are never kept, and the in-memory baseline holds device/inode pairs.
/// Items already in the Trash at start or when a Trash folder first becomes readable (a volume mounted
/// later, access granted again), and items put back from it, never count.
public final class TrashObserver {
    struct FileKey: Hashable {
        let device: UInt64
        let inode: UInt64
    }

    private let directories: () -> [URL]
    private let quiet: TimeInterval
    private let onNew: ([TownState.Item]) -> Void
    /// Baseline per Trash folder listed by the last scan; a folder without one is only baselined.
    private var known: [URL: Set<FileKey>] = [:]
    private var stream: FSEventStreamRef?
    private var pending: DispatchWorkItem?

    /// ~/.Trash plus the current user's .Trashes folder on each mounted volume.
    public static var defaultDirectories: [URL] {
        let volumes = FileManager.default.mountedVolumeURLs(includingResourceValuesForKeys: nil, options: [.skipHiddenVolumes]) ?? []
        return directories(home: FileManager.default.homeDirectoryForCurrentUser, volumes: volumes.filter { $0.path != "/" })
    }

    /// Explicit `isDirectory`, so a folder's URL (the baseline key) is the same before and after it exists.
    static func directories(home: URL, volumes: [URL]) -> [URL] {
        [home.appendingPathComponent(".Trash", isDirectory: true)]
            + volumes.map { $0.appendingPathComponent(".Trashes/\(getuid())", isDirectory: true) }
    }

    /// `directories` is read again on every scan, so volumes mounted later are picked up.
    public init(directories: @escaping @autoclosure () -> [URL] = TrashObserver.defaultDirectories,
                quiet: TimeInterval = 2, onNew: @escaping ([TownState.Item]) -> Void) {
        self.directories = directories
        self.quiet = quiet
        self.onNew = onNew
    }

    deinit { stop() }

    /// Takes the baseline and starts FSEvents. false when the first (home) Trash can't be listed,
    /// which without Full Disk Access is the normal case.
    @discardableResult
    public func start() -> Bool {
        stop()
        let snapshot = snapshot()
        guard let home = directories().first, snapshot[home] != nil else { return false }
        known = snapshot.mapValues { Set($0.keys) }
        var context = FSEventStreamContext(version: 0, info: Unmanaged.passUnretained(self).toOpaque(), retain: nil, release: nil, copyDescription: nil)
        // /Volumes covers Trash folders that don't exist yet: volumes mounted later, or a volume's first trashed item.
        // Only events inside a Trash folder count, so other writes on a volume can't keep a cleanup open;
        // a mount or unmount rescans so that volume's baseline is taken or dropped right away.
        stream = FSEventStreamCreate(nil, { _, info, count, paths, flags, _ in
            let observer = Unmanaged<TrashObserver>.fromOpaque(info!).takeUnretainedValue()
            let paths = paths.assumingMemoryBound(to: UnsafePointer<CChar>.self)
            let trash = observer.directories().map(\.path)
            let mounts = UInt32(kFSEventStreamEventFlagMount | kFSEventStreamEventFlagUnmount)
            if (0..<count).contains(where: { i in
                flags[i] & mounts != 0 || trash.contains { String(cString: paths[i]).hasPrefix($0) }
            }) { observer.changed() }
        }, &context, [home.path, "/Volumes"] as CFArray, FSEventStreamEventId(kFSEventStreamEventIdSinceNow), 0.5,
           FSEventStreamCreateFlags(kFSEventStreamCreateFlagNone))
        guard let stream else { return false }
        FSEventStreamSetDispatchQueue(stream, .main)
        FSEventStreamStart(stream)
        return true
    }

    public func stop() {
        pending?.cancel()
        pending = nil
        guard let stream else { return }
        FSEventStreamStop(stream)
        FSEventStreamInvalidate(stream)
        FSEventStreamRelease(stream)
        self.stream = nil
    }

    /// One cleanup is a run of Trash changes followed by `quiet` seconds without one; only then is the
    /// Trash rescanned, so a long Finder move is one report and the per-cleanup cap applies to all of it.
    func changed() {
        pending?.cancel()
        let work = DispatchWorkItem { [weak self] in self?.rescan() }
        pending = work
        DispatchQueue.main.asyncAfter(deadline: .now() + quiet, execute: work)
    }

    /// Reports entries that weren't there last time, in Trash folders that were listed last time.
    /// A file, a folder and a package are one item each; links don't count.
    func rescan() {
        let snapshot = snapshot()
        let items = snapshot.flatMap { dir, files in
            known[dir].map { seen in files.filter { !seen.contains($0.key) }.compactMap(\.value) } ?? []
        }
        known = snapshot.mapValues { Set($0.keys) }
        if !items.isEmpty { onNew(items) }
    }

    /// Every Trash folder that can be listed right now, with its entries.
    private func snapshot() -> [URL: [FileKey: TownState.Item?]] {
        let keys: Set<URLResourceKey> = [.isRegularFileKey, .isSymbolicLinkKey, .isDirectoryKey, .isPackageKey, .fileSizeKey, .contentTypeKey]
        var out: [URL: [FileKey: TownState.Item?]] = [:]
        for (i, dir) in directories().enumerated() {
            let urls: [URL]
            do {
                urls = try FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: Array(keys), options: [.skipsHiddenFiles])
            } catch CocoaError.fileReadNoSuchFile where i > 0 {
                // A mounted volume gets its Trash folder with the first item thrown away there.
                urls = []
            } catch {
                continue
            }
            var files: [FileKey: TownState.Item?] = [:]
            for url in urls {
                var st = stat()
                guard lstat(url.path, &st) == 0 else { continue }
                let v = try? url.resourceValues(forKeys: keys)
                let kind = Classifier.kind(contentType: v?.contentType, fileName: url.lastPathComponent)
                // A folder is never opened or measured: one S item, with a shop kind only when it is a package.
                let item: TownState.Item? =
                    v?.isSymbolicLink == true ? nil
                    : v?.isRegularFile == true ? .init(kind, Tier(bytes: Int64(v?.fileSize ?? 0)))
                    : v?.isDirectory == true ? .init(v?.isPackage == true ? kind : nil, .s)
                    : nil
                // updateValue keeps non-countable entries (nil) in the baseline instead of dropping the key.
                files.updateValue(item, forKey: FileKey(device: UInt64(st.st_dev), inode: UInt64(st.st_ino)))
            }
            out[dir] = files
        }
        return out
    }
}
