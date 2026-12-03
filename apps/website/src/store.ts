// Shared scroll state. Written by GSAP ScrollTrigger in App.tsx,
// read every frame by the 3D pizza scene. Plain object, so no React re-renders.
export const story = {
  p: 0, // 0 to 1 progress through the sticky story
  mobile: false,
};
