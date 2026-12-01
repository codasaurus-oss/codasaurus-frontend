// Both tiles ship in the bundle and the app's own theme class picks one, so the
// mark follows the manual toggle without a media query or a first-paint flash.
function BrandMark({ size }: { size: number }) {
  return (
    <>
      <img
        src="/brand/light/app-icon.svg"
        alt=""
        width={size}
        height={size}
        className="shrink-0 dark:hidden"
      />
      <img
        src="/brand/dark/app-icon.svg"
        alt=""
        width={size}
        height={size}
        className="hidden shrink-0 dark:block"
      />
    </>
  )
}

export { BrandMark }
