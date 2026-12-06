import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import App from './App'

/**
 * End-to-end smoke test using a real (fake) IndexedDB, simulating what a
 * browser actually does on first launch. Exists because this agent cannot
 * open a real browser in this environment — this is the closest verifiable
 * substitute for "does the app actually render something, or stay blank".
 */
describe('App (first launch, no existing data)', () => {
  it('mounts and shows the country setup screen first, instead of staying blank', async () => {
    render(
      <BrowserRouter>
        <App />
      </BrowserRouter>,
    )

    expect(await screen.findByText('Bienvenue sur Commande Sûre')).toBeInTheDocument()
    // A representative sample of the 24 supported countries should be listed.
    expect(screen.getByText('Sénégal')).toBeInTheDocument()
    expect(screen.getByText('Cameroun')).toBeInTheDocument()
    expect(screen.getByText('Maroc')).toBeInTheDocument()
  })
})
