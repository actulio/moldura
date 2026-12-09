// Full-screen UIWebView showing the frame page (www/index.html?native=1 from the app bundle).
// Photos and settings come from /var/mobile/Media/Moldura (written by `npm run ipad:sync` over SSH).
// Manual retain/release: ARC for iOS 8 needs libarclite, which modern toolchains no longer ship.
#import "MDFrameViewController.h"

static NSString *const kMediaDir = @"/var/mobile/Media/Moldura";
static const NSTimeInterval kStateInterval = 60.0;

@implementation MDFrameViewController {
    UIWebView *_webView;
    NSTimer *_timer;
    BOOL _pageReady;
    NSString *_lockOrientation; // none | portrait | landscape
    CGFloat _savedBrightness;   // < 0: not dimmed
    CGFloat _requestedLevel;    // < 0: none
}

- (instancetype)init {
    if ((self = [super init])) {
        _lockOrientation = [@"none" retain];
        _savedBrightness = -1;
        _requestedLevel = -1;
    }
    return self;
}

- (void)dealloc {
    [_timer invalidate];
    _webView.delegate = nil;
    [_webView release];
    [_lockOrientation release];
    [super dealloc];
}

- (void)loadView {
    UIView *root = [[UIView alloc] initWithFrame:[UIScreen mainScreen].bounds];
    root.backgroundColor = [UIColor blackColor];
    self.view = root;
    [root release];

    _webView = [[UIWebView alloc] initWithFrame:root.bounds];
    _webView.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
    _webView.backgroundColor = [UIColor blackColor];
    _webView.opaque = YES;
    _webView.delegate = self;
    _webView.scrollView.scrollEnabled = NO;
    _webView.scrollView.bounces = NO;
    _webView.dataDetectorTypes = UIDataDetectorTypeNone;
    [root addSubview:_webView];
}

- (void)viewDidLoad {
    [super viewDidLoad];
    // The page is local and tiny; photos are large: keep WebKit's URL cache out of memory.
    [[NSURLCache sharedURLCache] setMemoryCapacity:0];
    NSString *index = [[NSBundle mainBundle] pathForResource:@"index" ofType:@"html" inDirectory:@"www"];
    NSString *url = [[[NSURL fileURLWithPath:index] absoluteString] stringByAppendingString:@"?native=1"];
    [_webView loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:url]]];
    _timer = [NSTimer scheduledTimerWithTimeInterval:kStateInterval target:self selector:@selector(pushState) userInfo:nil repeats:YES];
}

- (BOOL)prefersStatusBarHidden {
    return YES;
}

- (void)didReceiveMemoryWarning {
    [super didReceiveMemoryWarning];
    [[NSURLCache sharedURLCache] removeAllCachedResponses];
}

#pragma mark - state.json → page

- (void)pushState {
    if (!_pageReady) return;
    NSData *data = [NSData dataWithContentsOfFile:[kMediaDir stringByAppendingPathComponent:@"state.json"]];
    NSString *json = @"null";
    if (data) {
        NSDictionary *state = [NSJSONSerialization JSONObjectWithData:data options:0 error:NULL];
        if ([state isKindOfClass:[NSDictionary class]]) {
            NSDictionary *settings = state[@"settings"];
            if ([settings isKindOfClass:[NSDictionary class]]) [self applyLockOrientation:settings[@"lockOrientation"]];
            NSString *text = [[[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] autorelease];
            // JSON is JavaScript except for these two line terminators.
            text = [text stringByReplacingOccurrencesOfString:@" " withString:@"\\u2028"];
            text = [text stringByReplacingOccurrencesOfString:@" " withString:@"\\u2029"];
            if (text) json = text;
        }
    }
    NSString *base = [[NSURL fileURLWithPath:kMediaDir isDirectory:YES] absoluteString];
    NSString *js = [NSString stringWithFormat:@"window.molduraState && window.molduraState(%@, \"%@\")", json, base];
    [_webView stringByEvaluatingJavaScriptFromString:js];
}

#pragma mark - UIWebViewDelegate (JS → native bridge: moldura://<cmd>?<args>)

- (BOOL)webView:(UIWebView *)webView shouldStartLoadWithRequest:(NSURLRequest *)request navigationType:(UIWebViewNavigationType)type {
    NSURL *url = request.URL;
    if ([url.scheme isEqualToString:@"moldura"]) {
        [self handleCommand:url.host query:url.query];
        return NO;
    }
    // Only the bundled page (and its reloads) may load in the frame.
    return [url isFileURL];
}

- (void)webViewDidFinishLoad:(UIWebView *)webView {
    if (!_pageReady) {
        _pageReady = YES;
        [self pushState];
    }
}

- (void)handleCommand:(NSString *)cmd query:(NSString *)query {
    if ([cmd isEqualToString:@"ready"]) {
        // The page (re)loaded, e.g. its daily reload: hand it the state right away.
        _pageReady = YES;
        [self pushState];
    } else if ([cmd isEqualToString:@"brightness"]) {
        NSString *level = [[query componentsSeparatedByString:@"level="] lastObject];
        if ([level isEqualToString:@"restore"]) {
            _requestedLevel = -1;
            [self restoreBrightness];
        } else {
            _requestedLevel = MAX(0, MIN(1, [level floatValue]));
            [self reapplyBrightness];
        }
    }
}

#pragma mark - brightness

- (void)reapplyBrightness {
    if (_requestedLevel < 0) return;
    UIScreen *screen = [UIScreen mainScreen];
    if (_savedBrightness < 0) _savedBrightness = screen.brightness;
    screen.brightness = _requestedLevel;
}

- (void)restoreBrightness {
    if (_savedBrightness < 0) return;
    [UIScreen mainScreen].brightness = _savedBrightness;
    _savedBrightness = -1;
}

#pragma mark - orientation lock

- (void)applyLockOrientation:(id)value {
    NSString *lock = [value isKindOfClass:[NSString class]] ? value : @"none";
    if ([lock isEqualToString:_lockOrientation]) return;
    [_lockOrientation release];
    _lockOrientation = [lock copy];

    UIInterfaceOrientation current = [UIApplication sharedApplication].statusBarOrientation;
    if (!((1 << current) & [self supportedInterfaceOrientations])) {
        // Turn the screen now instead of waiting for the iPad to be rotated.
        UIInterfaceOrientation target = [lock isEqualToString:@"portrait"] ? UIInterfaceOrientationPortrait : UIInterfaceOrientationLandscapeLeft;
        [[UIDevice currentDevice] setValue:@(target) forKey:@"orientation"];
    }
    [UIViewController attemptRotationToDeviceOrientation];
}

- (BOOL)shouldAutorotate {
    return YES;
}

- (UIInterfaceOrientationMask)supportedInterfaceOrientations {
    if ([_lockOrientation isEqualToString:@"portrait"]) return UIInterfaceOrientationMaskPortrait | UIInterfaceOrientationMaskPortraitUpsideDown;
    if ([_lockOrientation isEqualToString:@"landscape"]) return UIInterfaceOrientationMaskLandscape;
    return UIInterfaceOrientationMaskAll;
}

@end
