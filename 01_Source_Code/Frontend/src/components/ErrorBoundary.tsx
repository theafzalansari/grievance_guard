import { Component, type ReactNode } from 'react'

export class ErrorBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return <main className="grid min-h-screen place-items-center bg-[var(--color-canvas)] p-6 text-[var(--color-ink)]">
      <section role="alert" className="max-w-lg rounded-2xl border border-[var(--color-hairline)] bg-[var(--color-surface)] p-8">
        <h1 className="type-heading-xl">Something went wrong</h1>
        <p className="my-4">We couldn't display this page. Reload to try again or return home.</p>
        <button className="btn-mainline-primary px-4 py-2" onClick={() => window.location.reload()}>Reload</button>
        <a className="ml-4 underline" href="/">Home</a>
      </section>
    </main>
  }
}
