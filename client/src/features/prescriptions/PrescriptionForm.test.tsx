import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { createRoutesStub } from 'react-router'
import { I18nProvider } from '@/i18n/I18nProvider'
import type { Prescription } from '@/types/database'
import { PrescriptionForm } from './PrescriptionForm'

function renderForm(prescription?: Partial<Prescription>, invalid: string[] = []) {
  const Stub = createRoutesStub([
    {
      path: '/',
      Component: () => (
        <PrescriptionForm medications={[]} today="2026-11-16" prescription={prescription as Prescription | undefined} invalid={invalid} />
      ),
    },
  ])
  render(
    <I18nProvider locale="fr">
      <Stub initialEntries={['/']} />
    </I18nProvider>,
  )
}

afterEach(cleanup)

// In page order (Testing Library's label queries group fields by how they're labelled).
const timeFields = () => Array.from(document.querySelectorAll<HTMLInputElement>('input[name="dose_times"]'))

describe('PrescriptionForm dose times', () => {
  it('starts with 08:00 and an empty field to add a time, without times of day to tick', async () => {
    renderForm()
    expect((await screen.findByLabelText('Heure de prise 1')) as HTMLInputElement).toHaveValue('08:00')
    expect(screen.getByLabelText('Ajouter une heure')).toHaveValue('')
    expect(screen.queryByRole('checkbox', { name: /matin|midi|soir|coucher/i })).not.toBeInTheDocument()
    expect(screen.getByText('Un rappel par jour, à 08:00.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /retirer/i })).not.toBeInTheDocument()
  })

  it('filling the empty field adds the time and a new empty field; each time can be removed', async () => {
    renderForm()
    fireEvent.change(await screen.findByLabelText('Ajouter une heure'), { target: { value: '20:00' } })

    expect(timeFields().map((input) => input.value)).toEqual(['08:00', '20:00', ''])
    expect(screen.getByText('2 rappels par jour : 08:00, 20:00.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Retirer l’heure 08:00' }))
    expect(timeFields().map((input) => input.value)).toEqual(['20:00', ''])
    expect(screen.getByText('Un rappel par jour, à 20:00.')).toBeInTheDocument()
  })

  it('says a time is needed after a submit without one, until a time is changed', async () => {
    renderForm(undefined, ['dose_times'])
    expect(await screen.findByText('Choisissez au moins une heure de prise.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Heure de prise 1'), { target: { value: '09:00' } })
    expect(screen.getByText('Un rappel par jour, à 09:00.')).toBeInTheDocument()
  })

  it('shows the saved times when editing, and stops adding fields at six', async () => {
    renderForm({ dose_times: ['08:00:00', '12:00:00', '16:00:00', '18:00:00', '20:00:00', '22:00:00'], start_date: '2026-11-01' })
    await screen.findByLabelText('Heure de prise 1')
    expect(timeFields().map((input) => input.value)).toEqual(['08:00', '12:00', '16:00', '18:00', '20:00', '22:00'])
    expect(screen.queryByLabelText('Ajouter une heure')).not.toBeInTheDocument()
  })
})
