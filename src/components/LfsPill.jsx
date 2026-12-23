export default function LfsPill({ active }) {
  if (!active) return null
  return <span className="lfs-pill active" title="Git LFS is available">LFS</span>
}
