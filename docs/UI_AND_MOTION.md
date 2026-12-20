# Customer UI and motion

The customer workspace uses the existing Black Market Digital Studio identity: dark surfaces, neutral text, fine borders, and restrained light effects. Shared CSS custom properties live in `src/app/globals.css`; Tailwind extensions in `tailwind.config.ts` reference those properties instead of duplicating values.

## Responsive layout

- The desktop customer sidebar is collapsible and its navigation scrolls independently from the pinned account footer.
- The mobile quick navigation contains Home, Orders, New order, Wallet, and More. More contains the remaining workspace pages, including Project messages.
- Customer pages share a centered content width. Mobile layouts use safe-area padding and dynamic viewport units.
- Orders keep search visible on mobile and move status/sort controls into a keyboard-trappable dialog.
- Project messages show the conversation list first on phones and reveal the thread after a conversation is selected. Desktop remains master-detail.

## Motion and accessibility

- The customer Motion preference offers Full, Reduced, and Off. It follows `prefers-reduced-motion` until the customer selects a mode, then persists that choice on the device.
- Off disables CSS animation/transition, smooth scrolling, and Three.js scenes. Reduced Motion also uses the static 3D fallback and suppresses non-essential Framer Motion effects.
- Use `useMotionSafe()` before adding non-essential motion. System and saved preferences must both be honored.
- The wallet balance ticker and pointer-only card tilt are disabled for Reduced and Off. Decorative transaction sparklines are generated from existing transaction records and do not replace the displayed totals.
- Keep focus indicators visible, give icon-only controls accessible names and tooltips, and announce asynchronous state with status or alert roles.
- Provide non-animated controls and content fallbacks; motion must never block payment details, forms, or navigation.
- Avoid hover-only behavior; touch controls should have at least a 44px target.

## Adding a Three.js scene

1. Implement a `SceneFactory` in `src/components/three/scenes/` and return a `SceneController`.
2. Provide `dispose()` for scene-owned resources and register DOM listeners through the scene scope.
3. Render through `SceneCanvas` and `use3DCapability()`. Do not create a separate animation loop or bypass the canvas visibility/context-loss handling.
4. Use a static fallback and reserve the scene's final dimensions before loading it. Keep Three.js imports dynamic and avoid loading scenes on non-dashboard customer pages.
5. Test WebGL unavailable, context loss, a hidden tab, a scrolled-offscreen scene, and reduced motion.

## Performance budget

- Do not add more than 80 kB gzipped to a route's first-load JavaScript without explicit review.
- Three.js should load on demand only for a scene that is visible and allowed by the selected capability tier.
- The canvas caps device pixel ratio at 1.5 on desktop and 1.25 on mobile/lite devices.
- Reuse geometry and materials, avoid per-frame allocations, and dispose scene resources on unmount.
- Compare route size and first-load JavaScript from `npm run build` before and after scene or motion changes.
