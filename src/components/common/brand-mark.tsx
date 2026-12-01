// The supplied app icon carries the approved white tile and clear space, so
// dark surfaces need no recolour or extra wrapper (brand guidelines §04).
function BrandMark({ size }: { size: number }) {
  return (
    <img src="/brand/app-icon.svg" alt="" width={size} height={size} className="shrink-0" />
  )
}

export { BrandMark }
