import Link from "next/link";

export default function NotFound() {
  return <main id="main" className="minimal-auth-main"><section className="minimal-auth-panel"><h1>Page not found</h1><Link href="/" className="minimal-home-start">Back to home</Link></section></main>;
}
