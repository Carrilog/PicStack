import SwiftUI

@main
struct PicStackMobileApp: App {
    @StateObject private var syncManager = SyncManager()

    var body: some Scene {
        WindowGroup {
            MainWorkspaceView(sync: syncManager)
                .preferredColorScheme(syncManager.theme.preferredColorScheme)
        }
    }
}
