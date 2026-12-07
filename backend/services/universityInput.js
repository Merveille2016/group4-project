// Checks and tidies the body of a create/update request before it reaches Mongoose

const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const URL_PATTERN = /^https?:\/\/[^\s/$.?#].[^\s]*$/i;

const LIMITS = {
  short: 30, name: 200, altName: 200, city: 100, region: 100,
  location: 300, branches: 500, website: 300, websiteNote: 200, phone: 200,
};
const REQUIRED = { short: 'Short name', name: 'Name', city: 'Town' };

function toSlug(text) {
  return String(text)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function optionalText(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed || null;
}

function parseDepartments(value) {
  if (value === undefined || value === null) return { departments: [] };
  if (!Array.isArray(value)) return { error: 'Departments must be a list' };
  if (value.length > 100) return { error: 'A school can have at most 100 departments' };

  const departments = [];
  for (const [i, dept] of value.entries()) {
    const name = typeof dept?.name === 'string' ? dept.name.trim() : '';
    if (!name) return { error: `Department ${i + 1} needs a name` };
    if (name.length > 200) return { error: `Department ${i + 1} name is too long` };

    const rawCourses = dept.courses ?? [];
    if (!Array.isArray(rawCourses) || rawCourses.some((c) => typeof c !== 'string')) {
      return { error: `Courses for "${name}" must be a list of text` };
    }
    const courses = rawCourses.map((c) => c.trim()).filter(Boolean);
    if (courses.length > 200) return { error: `"${name}" has too many courses` };
    if (courses.some((c) => c.length > 300)) return { error: `A course in "${name}" is too long` };

    departments.push({ name, courses });
  }
  return { departments };
}

// Returns { data } on success or { error } with a message for the user
function parseUniversity(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Send the school details as JSON' };

  const data = {};
  for (const [field, max] of Object.entries(LIMITS)) {
    const value = optionalText(body[field]);
    if (value === undefined) return { error: `${field} must be text` };
    if (value && value.length > max) return { error: `${field} must be ${max} characters or fewer` };
    data[field] = value;
  }

  for (const [field, label] of Object.entries(REQUIRED)) {
    if (!data[field]) return { error: `${label} is required` };
  }

  if (data.website && !URL_PATTERN.test(data.website)) {
    return { error: 'Website must start with http:// or https://' };
  }
  if (data.website) data.websiteNote = null;

  const slugSource = optionalText(body.slug);
  if (slugSource === undefined) return { error: 'slug must be text' };
  data.slug = toSlug(slugSource || data.short);
  if (!SLUG_PATTERN.test(data.slug) || data.slug.length > 60) {
    return { error: 'The URL name can only use letters, numbers and dashes' };
  }

  const { departments, error } = parseDepartments(body.departments);
  if (error) return { error };
  data.departments = departments;

  return { data };
}

module.exports = { parseUniversity, toSlug };
