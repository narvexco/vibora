import { formatNationalPhoneInput, internationalPhoneOptions, normalizeWhatsAppNumber, readPhoneInput } from './phone-utils.js';

const avatarPathFor = (userId, path) => typeof path === 'string' && new RegExp(`^${userId}/avatar\\.(?:jpg|png|webp)$`).test(path) ? path : '';
const publicAvatarUrl = (supabase, userId, path) => {
  const safePath = avatarPathFor(userId, path);
  return safePath ? supabase.storage.from('vibora-avatars').getPublicUrl(safePath).data.publicUrl || '' : '';
};
const initialsFor = (name) => String(name || 'F').trim().split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase() || 'F';

export function openFreelancerProfileEditor({ profile, user, supabase, modalLayer, openModal, closeModal, showToast, escapeHtml, renderWorkspace }) {
  const metadata = user.user_metadata || {};
  const phone = readPhoneInput(metadata.whatsapp_number || '', metadata.whatsapp_country || 'IN');
  let existingAvatarPath = avatarPathFor(user.id, metadata.avatar_path);
  const existingAvatarUrl = publicAvatarUrl(supabase, user.id, existingAvatarPath);
  const avatarPreview = existingAvatarUrl
    ? `<img src="${escapeHtml(existingAvatarUrl)}" alt="Your profile photo">`
    : `<span>${escapeHtml(initialsFor(profile.display_name || metadata.display_name || user.email))}</span>`;

  openModal('Shape your public profile', `<form id="freelancer-profile-form" class="freelancer-profile-form" novalidate>
    <p class="freelancer-profile-intro">Your profile saves automatically as you edit. Add a clear photo, the work you do, and the experience clients should know about. Approved profiles are visible in the public directory.</p>
    <section class="profile-avatar-editor"><span class="profile-avatar-preview" data-profile-photo-preview>${avatarPreview}</span><div><b>Profile picture</b><small>JPG, PNG, or WebP · up to 2 MB</small><label class="profile-photo-button">Choose photo<input name="avatar_file" type="file" accept="image/jpeg,image/png,image/webp" data-profile-photo></label></div></section>
    <label>Display name<input class="modal__input" name="display_name" maxlength="72" value="${escapeHtml(profile.display_name || metadata.display_name || '')}"></label>
    <label>Studio name<input class="modal__input" name="workspace_name" maxlength="80" value="${escapeHtml(profile.workspace_name || metadata.workspace_name || '')}"></label>
    <label>Primary service / headline<input class="modal__input" name="primary_skill" maxlength="90" placeholder="e.g. Skincare brand designer" value="${escapeHtml(metadata.primary_skill || '')}"></label>
    <label>Search tags<input class="modal__input" name="skills" maxlength="220" placeholder="Skincare, beauty branding, product design" value="${escapeHtml((Array.isArray(metadata.skills) ? metadata.skills : String(metadata.skills || '').split(',')).filter(Boolean).slice(0, 4).join(', '))}"><small>Add up to 4 focused skills, separated by commas.</small></label>
    <label>Years of experience<input class="modal__input" name="years_experience" type="number" min="0" max="60" step="1" inputmode="numeric" placeholder="e.g. 5" value="${escapeHtml(metadata.years_experience ?? '')}"></label>
    <label>Short introduction<textarea class="modal__input" name="public_bio" rows="4" maxlength="500" placeholder="What do you do, who do you help, and how do you work?">${escapeHtml(metadata.public_bio || '')}</textarea><small>Up to 500 characters</small></label>
    <label>WhatsApp number <span class="profile-field-hint">Choose your country calling code</span><span class="phone-input phone-input--global"><select name="whatsapp_country" aria-label="WhatsApp country calling code">${internationalPhoneOptions(phone.country)}</select><input class="modal__input" name="whatsapp_number" type="tel" inputmode="tel" autocomplete="tel-national" maxlength="24" placeholder="Phone number" data-global-phone value="${escapeHtml(phone.nationalNumber)}"></span></label>
    <label class="profile-whatsapp-consent"><input name="whatsapp_public" type="checkbox" ${metadata.whatsapp_public === true ? 'checked' : ''}><span>I agree that signed-in clients can view this number after I accept their proposal</span></label>
    <p class="profile-field-hint">Contact stays hidden until a client selects your proposal. You can opt out any time.</p>
    <p class="profile-autosave-state" data-profile-save-state role="status" aria-live="polite">All changes saved</p>
    <div class="freelancer-profile-feedback" data-profile-error aria-live="polite" hidden></div>
    <button type="button" class="button button--primary" data-profile-finish>Done</button>
  </form>`, true);

  const form = modalLayer.querySelector('#freelancer-profile-form');
  if (!form) return;
  const state = form.querySelector('[data-profile-save-state]');
  const errorNode = form.querySelector('[data-profile-error]');
  const finish = form.querySelector('[data-profile-finish]');
  const photoInput = form.querySelector('[data-profile-photo]');
  const photoPreview = form.querySelector('[data-profile-photo-preview]');
  let saveTimer;
  let uploadInProgress = false;
  let saveInProgress = false;
  let saveAgain = false;
  let changed = 0;
  let saved = 0;
  let closing = false;

  const readValues = () => {
    const values = Object.fromEntries(new FormData(form).entries());
    const skills = [...new Set(String(values.skills || '').split(',').map((tag) => tag.trim().replace(/\s+/g, ' ').slice(0, 40)).filter(Boolean))].slice(0, 4);
    const whatsappNumber = normalizeWhatsAppNumber(values.whatsapp_number, values.whatsapp_country || 'IN');
    const phoneInput = String(values.whatsapp_number || '').trim();
    const phoneIncomplete = Boolean(phoneInput && !whatsappNumber);
    const sharingRequested = values.whatsapp_public === 'on';
    return {
      display_name: String(values.display_name || '').trim().slice(0, 72),
      workspace_name: String(values.workspace_name || '').trim().slice(0, 80),
      primary_skill: String(values.primary_skill || '').trim().slice(0, 90),
      skills,
      public_bio: String(values.public_bio || '').trim().slice(0, 500),
      years_experience: Math.max(0, Math.min(60, Number(values.years_experience) || 0)),
      whatsapp_number: phoneIncomplete ? String(metadata.whatsapp_number || '') : whatsappNumber,
      whatsapp_country: phoneIncomplete ? String(metadata.whatsapp_country || 'IN') : String(values.whatsapp_country || 'IN').slice(0, 2),
      whatsapp_public: phoneIncomplete ? metadata.whatsapp_public === true : Boolean(sharingRequested && whatsappNumber),
      avatar_path: existingAvatarPath || metadata.avatar_path || '',
    };
  };

  const updatePreview = (next) => {
    const name = next.display_name || 'Your studio';
    const nameNode = document.querySelector('[data-freelancer-name]');
    if (nameNode) nameNode.textContent = name;
    const workspaceNode = document.querySelector('[data-freelancer-workspace]');
    if (workspaceNode) workspaceNode.textContent = next.workspace_name || 'Add your studio name';
    const focusNode = document.querySelector('[data-freelancer-focus]');
    if (focusNode) focusNode.textContent = next.primary_skill || 'Choose the skills you want clients to find.';
    const bioNode = document.querySelector('[data-freelancer-bio]');
    if (bioNode) bioNode.textContent = next.public_bio || 'Your introduction will appear here after you add it.';
    const avatarNode = document.querySelector('[data-freelancer-avatar]');
    const headerAvatar = document.querySelector('[data-header-avatar]');
    const avatarUrl = publicAvatarUrl(supabase, user.id, next.avatar_path);
    if (avatarNode) avatarNode.innerHTML = avatarUrl ? `<img src="${escapeHtml(avatarUrl)}" alt="">` : escapeHtml(initialsFor(name));
    if (headerAvatar) headerAvatar.innerHTML = avatarUrl ? `<img src="${escapeHtml(avatarUrl)}" alt="">` : escapeHtml(initialsFor(name));
    const headerName = document.querySelector('[data-header-freelancer-name]');
    if (headerName) headerName.textContent = name;
    const experienceNode = document.querySelector('[data-freelancer-experience]');
    if (experienceNode) experienceNode.textContent = next.years_experience ? `${next.years_experience} years of experience` : '';
    const skillsNode = document.querySelector('[data-freelancer-skills]');
    if (skillsNode) skillsNode.replaceChildren(...next.skills.map((skill) => { const tag = document.createElement('span'); tag.textContent = skill; return tag; }));
  };

  const persistLatest = async () => {
    if (saveInProgress) { saveAgain = true; return; }
    saveInProgress = true;
    let failed = false;
    finish.disabled = true;
    try {
      do {
        saveAgain = false;
        const version = changed;
        const next = readValues();
        state.textContent = 'Saving changes…';
        errorNode.hidden = true;
        const { error: authError } = await supabase.auth.updateUser({ data: next });
        if (authError) throw authError;
        const { error: profileError } = await supabase.from('profiles').update({ display_name: next.display_name, workspace_name: next.workspace_name }).eq('id', user.id);
        if (profileError) throw profileError;
        user.user_metadata = { ...user.user_metadata, ...next };
        metadata.avatar_path = next.avatar_path;
        saved = version;
        updatePreview(next);
        if (changed !== version) saveAgain = true;
      } while (saveAgain);
      state.textContent = saved === changed ? (String(form.elements.namedItem('whatsapp_number').value || '').trim() && !normalizeWhatsAppNumber(form.elements.namedItem('whatsapp_number').value, form.elements.namedItem('whatsapp_country').value) ? 'Other changes saved · finish phone number' : 'Saved just now') : 'Saving latest edits…';
    } catch (error) {
      failed = true;
      errorNode.hidden = false;
      errorNode.textContent = error?.message?.toLowerCase().includes('bucket') || error?.message?.toLowerCase().includes('object')
        ? 'Photo storage is not ready yet. Run supabase/freelancer-profile-photos.sql in Supabase, then try again.'
        : 'We could not save your latest change. Check your connection and try again.';
      state.textContent = 'Not saved';
    } finally {
      saveInProgress = false;
      finish.disabled = false;
      if (failed) {
        saveAgain = false;
      } else if (saveAgain || saved !== changed) {
        state.textContent = 'Unsaved changes';
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => void persistLatest(), 350);
      } else if (closing && saved === changed) {
        closeModal();
        await renderWorkspace();
        showToast('Profile saved', 'Your changes are ready for admin review.');
      }
    }
  };

  const scheduleSave = () => {
    changed += 1;
    state.textContent = 'Unsaved changes';
    errorNode.hidden = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => void persistLatest(), 650);
  };

  form.addEventListener('input', (event) => {
    if (event.target === photoInput) return;
    if (event.target.matches('[data-global-phone]')) {
      const country = form.elements.namedItem('whatsapp_country').value;
      if (event.target.value.trim().startsWith('+')) {
        const detected = readPhoneInput(event.target.value, country);
        if (detected.country !== country) form.elements.namedItem('whatsapp_country').value = detected.country;
      }
      event.target.value = formatNationalPhoneInput(event.target.value, country);
    }
    scheduleSave();
  });
  form.addEventListener('change', (event) => {
    if (event.target === photoInput) return;
    if (event.target.name === 'whatsapp_country') {
      const number = form.elements.namedItem('whatsapp_number');
      number.value = formatNationalPhoneInput(number.value, event.target.value);
    }
    scheduleSave();
  });
  form.addEventListener('submit', (event) => { event.preventDefault(); closing = true; clearTimeout(saveTimer); void persistLatest(); });
  finish.addEventListener('click', () => {
    closing = true;
    clearTimeout(saveTimer);
    if (saved === changed && !saveInProgress && !uploadInProgress) {
      closeModal();
      void renderWorkspace();
      return;
    }
    void persistLatest();
  });

  photoInput.addEventListener('change', async () => {
    const file = photoInput.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      errorNode.hidden = false;
      errorNode.textContent = 'Choose a JPG, PNG, or WebP photo smaller than 2 MB.';
      photoInput.value = '';
      return;
    }
    uploadInProgress = true;
    finish.disabled = true;
    state.textContent = 'Uploading photo…';
    try {
      if ('createImageBitmap' in window) {
        const decoded = await createImageBitmap(file);
        decoded.close();
      } else {
        const previewUrl = URL.createObjectURL(file);
        try {
          await new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = resolve;
            image.onerror = reject;
            image.src = previewUrl;
          });
        } finally { URL.revokeObjectURL(previewUrl); }
      }
      const extension = file.type === 'image/jpeg' ? 'jpg' : file.type === 'image/png' ? 'png' : 'webp';
      const newPath = `${user.id}/avatar.${extension}`;
      const { error: uploadError } = await supabase.storage.from('vibora-avatars').upload(newPath, file, { upsert: true, contentType: file.type, cacheControl: '3600' });
      if (uploadError) throw uploadError;
      const { error: updateError } = await supabase.auth.updateUser({ data: { avatar_path: newPath } });
      if (updateError) throw updateError;
      const oldPath = existingAvatarPath;
      existingAvatarPath = newPath;
      metadata.avatar_path = newPath;
      user.user_metadata = { ...user.user_metadata, avatar_path: newPath };
      const imageUrl = publicAvatarUrl(supabase, user.id, newPath);
      photoPreview.innerHTML = `<img src="${escapeHtml(imageUrl)}" alt="Your profile photo">`;
      changed += 1;
      saved = changed;
      updatePreview(readValues());
      state.textContent = 'Photo saved';
      if (oldPath && oldPath !== newPath) await supabase.storage.from('vibora-avatars').remove([oldPath]);
    } catch {
      errorNode.hidden = false;
      errorNode.textContent = 'Photo could not be uploaded. Run supabase/freelancer-profile-photos.sql in Supabase, then try again.';
      state.textContent = 'Photo not saved';
    } finally {
      uploadInProgress = false;
      finish.disabled = false;
      photoInput.value = '';
    }
  });
}
