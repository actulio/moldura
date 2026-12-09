#import "MDAppDelegate.h"
#import "MDFrameViewController.h"

@implementation MDAppDelegate {
    MDFrameViewController *_frame;
}

- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)options {
    self.window = [[[UIWindow alloc] initWithFrame:[UIScreen mainScreen].bounds] autorelease];
    self.window.backgroundColor = [UIColor blackColor];
    _frame = [[MDFrameViewController alloc] init];
    self.window.rootViewController = _frame;
    [self.window makeKeyAndVisible];
    application.idleTimerDisabled = YES;
    return YES;
}

- (void)applicationDidBecomeActive:(UIApplication *)application {
    // iOS can reset this while the app is in the background.
    application.idleTimerDisabled = YES;
    [_frame reapplyBrightness];
    [_frame pushState];
}

- (void)applicationWillResignActive:(UIApplication *)application {
    // Don't leave the whole iPad dimmed when switching away from the frame.
    [_frame restoreBrightness];
}

- (void)dealloc {
    [_frame release];
    [_window release];
    [super dealloc];
}

@end
