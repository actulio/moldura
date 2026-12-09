#import <UIKit/UIKit.h>

@interface MDFrameViewController : UIViewController <UIWebViewDelegate>
/** Re-reads state.json and hands it to the page (called every minute and on foreground). */
- (void)pushState;
/** Puts the screen brightness back to what it was before the app dimmed it. */
- (void)restoreBrightness;
/** Re-applies the brightness the page last asked for (after coming back to the foreground). */
- (void)reapplyBrightness;
@end
