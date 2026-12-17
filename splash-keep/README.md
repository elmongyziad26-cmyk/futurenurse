# The splash screen, kept whole

This is the exact index.html that shipped the photo splash: the markup, its inline CSS and
its script, including the count animation, the zoom, the ready-flag gate and the hard cut.

To restore it: `cp splash-keep/index.html index.html`, then put back the two `mounted()` /
`__fnSplashReady` lines in src/main.tsx and the tell in the Gate component of src/App.tsx
(the branch `splash-keep` holds that whole tree).
