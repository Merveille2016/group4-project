import { useState } from 'react'

const EMPTY = {
  short: '', name: '', altName: '', slug: '', city: '', region: '', location: '',
  branches: '', website: '', websiteNote: '', phone: '', departments: [],
}

// Courses are edited as one per line, which is easier than an input per course
function toDraft(university) {
  if (!university) return { ...EMPTY, departments: [{ name: '', courses: '' }] }
  const draft = { ...EMPTY }
  for (const key of Object.keys(EMPTY)) {
    if (key !== 'departments') draft[key] = university[key] ?? ''
  }
  draft.departments = university.departments.map((d) => ({ name: d.name, courses: d.courses.join('\n') }))
  return draft
}

function fromDraft(draft) {
  return {
    ...draft,
    departments: draft.departments
      .filter((d) => d.name.trim() || d.courses.trim())
      .map((d) => ({ name: d.name.trim(), courses: d.courses.split('\n').map((c) => c.trim()).filter(Boolean) })),
  }
}

function Field({ id, label, hint, required, children }) {
  return (
    <div className="school-field">
      <label htmlFor={id}>{label}{required && <span className="required" aria-hidden="true"> *</span>}</label>
      {children}
      {hint && <small>{hint}</small>}
    </div>
  )
}

function SchoolForm({ university, onSave, onCancel }) {
  const [draft, setDraft] = useState(() => toDraft(university))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const set = (key) => (e) => setDraft((d) => ({ ...d, [key]: e.target.value }))
  const setDept = (i, key) => (e) => setDraft((d) => ({
    ...d,
    departments: d.departments.map((dept, j) => (j === i ? { ...dept, [key]: e.target.value } : dept)),
  }))
  const addDept = () => setDraft((d) => ({ ...d, departments: [...d.departments, { name: '', courses: '' }] }))
  const removeDept = (i) => setDraft((d) => ({ ...d, departments: d.departments.filter((_, j) => j !== i) }))

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setSaving(true)
    try {
      await onSave(fromDraft(draft))
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  const input = (key, props = {}) => (
    <input id={`school-${key}`} value={draft[key]} onChange={set(key)} disabled={saving} {...props} />
  )

  return (
    <form className="school-form" onSubmit={handleSubmit}>
      <h3>{university ? `Edit ${university.short}` : 'Add a school'}</h3>

      <fieldset disabled={saving}>
        <legend>Basics</legend>
        <div className="school-form-grid">
          <Field id="school-short" label="Short name" required hint="Shown on the logo, e.g. UCAC-ICY">
            {input('short', { required: true, maxLength: 30, autoFocus: true })}
          </Field>
          <Field id="school-name" label="Full name" required>
            {input('name', { required: true, maxLength: 200 })}
          </Field>
          <Field id="school-altName" label="Other name" hint="Optional, e.g. the French name">
            {input('altName', { maxLength: 200 })}
          </Field>
          <Field id="school-slug" label="URL name" hint="Leave empty to make it from the short name">
            {input('slug', { maxLength: 60, pattern: '[a-z0-9]+(-[a-z0-9]+)*', title: 'Lowercase letters, numbers and dashes' })}
          </Field>
        </div>
      </fieldset>

      <fieldset disabled={saving}>
        <legend>Location and contact</legend>
        <div className="school-form-grid">
          <Field id="school-city" label="Town" required>{input('city', { required: true, maxLength: 100 })}</Field>
          <Field id="school-region" label="Region">{input('region', { maxLength: 100 })}</Field>
          <Field id="school-location" label="Address">{input('location', { maxLength: 300 })}</Field>
          <Field id="school-branches" label="Other campuses">{input('branches', { maxLength: 500 })}</Field>
          <Field id="school-website" label="Website" hint="Starts with https://">
            {input('website', { type: 'url', maxLength: 300, placeholder: 'https://' })}
          </Field>
          {!draft.website.trim() && (
            <Field id="school-websiteNote" label="Why there's no website" hint="Shown instead of a link">
              {input('websiteNote', { maxLength: 200 })}
            </Field>
          )}
          <Field id="school-phone" label="Phone" hint="Separate several numbers with ' / '">
            {input('phone', { maxLength: 200 })}
          </Field>
        </div>
      </fieldset>

      <fieldset disabled={saving}>
        <legend>Departments and courses</legend>
        {draft.departments.length === 0 && <p className="muted">No departments yet.</p>}
        <div className="dept-list">
          {draft.departments.map((dept, i) => (
            <div className="dept-row" key={i}>
              <div className="school-field">
                <label htmlFor={`dept-name-${i}`}>Department {i + 1}</label>
                <input id={`dept-name-${i}`} value={dept.name} onChange={setDept(i, 'name')} maxLength={200} placeholder="e.g. Faculty of Engineering" />
              </div>
              <div className="school-field">
                <label htmlFor={`dept-courses-${i}`}>Courses <small>(one per line)</small></label>
                <textarea id={`dept-courses-${i}`} value={dept.courses} onChange={setDept(i, 'courses')} rows={Math.min(8, Math.max(3, dept.courses.split('\n').length))} />
              </div>
              <button type="button" className="link-button danger" onClick={() => removeDept(i)}>Remove department</button>
            </div>
          ))}
        </div>
        <button type="button" className="cancel-button" onClick={addDept}>+ Add department</button>
      </fieldset>

      {error && <p className="delete-error" role="alert">{error}</p>}

      <div className="security-actions">
        <button type="button" className="cancel-button" onClick={onCancel} disabled={saving}>Cancel</button>
        <button type="submit" className="primary-button" disabled={saving}>
          {saving ? 'Saving...' : university ? 'Save changes' : 'Add school'}
        </button>
      </div>
    </form>
  )
}

export default SchoolForm
