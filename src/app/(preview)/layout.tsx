// Same chrome as the marketing site, but outside (marketing) so its
// loading.tsx Suspense boundary doesn't stream the shell before
// /preview/[id] can answer with a real 404 status.
export { default } from '../(marketing)/layout'
