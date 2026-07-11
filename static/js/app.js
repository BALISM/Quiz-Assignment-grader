(function () {
  'use strict';

  const form = document.getElementById('uploadForm');
  const resultPanel = document.getElementById('resultPanel');
  const submitBtn = document.getElementById('submitBtn');
  const btnText = submitBtn.querySelector('.btn-text');

  const imageInput = document.getElementById('image');
  const excelInput = document.getElementById('excel');
  const columnSelect = document.getElementById('column');
  const customColumnWrap = document.getElementById('customColumnWrap');
  const customColumnInput = document.getElementById('customColumn');

  const imageZone = document.getElementById('imageZone');
  const excelZone = document.getElementById('excelZone');
  const imageFileName = document.getElementById('imageFileName');
  const excelFileName = document.getElementById('excelFileName');
  const imagePreviewGrid = document.getElementById('imagePreviewGrid');

  const steps = document.querySelectorAll('.step-item');

  // Interactive state
  let selectedFiles = [];       // Array of File objects for images
  let activeEntries = [];       // Holds entries currently being edited
  let rosterRolls = [];        // Uppercase roll numbers from roster
  let rosterNames = [];        // Uppercase student names from roster
  let selectedColumnLetter = '';
  let excelFileNameStr = '';

  function setStep(activeIndex) {
    steps.forEach((step, i) => {
      step.classList.remove('active', 'done');
      if (i < activeIndex) step.classList.add('done');
      else if (i === activeIndex) step.classList.add('active');
    });
  }

  // Setup excel dropzone (single file)
  excelZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    excelZone.classList.add('dragover');
  });
  excelZone.addEventListener('dragleave', () => excelZone.classList.remove('dragover'));
  excelZone.addEventListener('drop', (e) => {
    e.preventDefault();
    excelZone.classList.remove('dragover');
    if (e.dataTransfer.files.length) {
      excelInput.files = e.dataTransfer.files;
      updateExcelFileName();
    }
  });
  excelInput.addEventListener('change', updateExcelFileName);

  function updateExcelFileName() {
    if (excelInput.files && excelInput.files[0]) {
      excelZone.classList.add('has-file');
      excelFileName.textContent = excelInput.files[0].name;
    } else {
      excelZone.classList.remove('has-file');
      excelFileName.textContent = '';
    }
  }

  // Setup multi-image dropzone
  imageZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    imageZone.classList.add('dragover');
  });
  imageZone.addEventListener('dragleave', () => imageZone.classList.remove('dragover'));
  imageZone.addEventListener('drop', (e) => {
    e.preventDefault();
    imageZone.classList.remove('dragover');
    if (e.dataTransfer.files.length) {
      addImages(e.dataTransfer.files);
    }
  });
  imageInput.addEventListener('change', (e) => {
    if (e.target.files.length) {
      addImages(e.target.files);
    }
  });

  function addImages(filesList) {
    Array.from(filesList).forEach((file) => {
      if (file.type.startsWith('image/')) {
        // Prevent exact duplicates
        if (!selectedFiles.some(f => f.name === file.name && f.size === file.size)) {
          selectedFiles.push(file);
        }
      }
    });
    renderImagePreviews();
  }

  function removeImage(idx) {
    selectedFiles.splice(idx, 1);
    renderImagePreviews();
  }

  function renderImagePreviews() {
    imagePreviewGrid.innerHTML = '';
    const placeholder = imageZone.querySelector('.dropzone__placeholder');

    if (selectedFiles.length > 0) {
      imageZone.classList.add('has-file');
      imagePreviewGrid.classList.remove('hidden');
      if (placeholder) placeholder.classList.add('hidden');

      // Update name text
      imageFileName.textContent = `${selectedFiles.length} page(s) selected`;

      selectedFiles.forEach((file, idx) => {
        const item = document.createElement('div');
        item.className = 'image-preview-item';

        const img = document.createElement('img');
        const removeBtn = document.createElement('span');
        removeBtn.className = 'remove-image-btn';
        removeBtn.innerHTML = '✕';
        removeBtn.title = 'Remove image';

        removeBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          removeImage(idx);
        });

        const reader = new FileReader();
        reader.onload = (e) => {
          img.src = e.target.result;
        };
        reader.readAsDataURL(file);

        item.appendChild(img);
        item.appendChild(removeBtn);
        imagePreviewGrid.appendChild(item);
      });
    } else {
      imageZone.classList.remove('has-file');
      imagePreviewGrid.classList.add('hidden');
      if (placeholder) placeholder.classList.remove('hidden');
      imageFileName.textContent = '';
      imageInput.value = '';
    }
  }

  function getSelectedColumn() {
    if (columnSelect.value === 'custom') {
      return customColumnInput.value.trim().toUpperCase();
    }
    return columnSelect.value;
  }

  function toggleCustomColumn() {
    const isCustom = columnSelect.value === 'custom';
    customColumnWrap.classList.toggle('hidden', !isCustom);
    if (isCustom) customColumnInput.focus();
  }

  columnSelect.addEventListener('change', toggleCustomColumn);
  toggleCustomColumn();

  function setLoading(loading) {
    submitBtn.disabled = loading;
    submitBtn.classList.toggle('loading', loading);
    btnText.textContent = loading ? 'Processing...' : 'Extract & Update Excel';
  }

  function buildFormData(confirm, finalEntries) {
    const fd = new FormData();
    fd.append('excel', excelInput.files[0]);
    fd.append('column', getSelectedColumn());
    fd.append('confirm', confirm ? 'true' : 'false');
    if (confirm && finalEntries) {
      fd.append('entries', JSON.stringify(finalEntries));
    } else {
      selectedFiles.forEach((file) => {
        fd.append('image', file);
      });
    }
    return fd;
  }

  function showError(message) {
    setStep(2);
    resultPanel.innerHTML = `
      <div class="results-card results-card--error">
        <div class="results-header">
          <div class="results-icon results-icon--error">✕</div>
          <div>
            <div class="results-title">Something went wrong</div>
            <div class="results-subtitle">${escapeHtml(message)}</div>
          </div>
        </div>
      </div>`;
    resultPanel.classList.add('visible');
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function normalizeRollNo(value) {
    if (!value) return '';
    return String(value)
      .trim()
      .toUpperCase()
      .replace(/\s*-\s*/g, '-')
      .replace(/\s+/g, '');
  }

  function rollsMatch(extracted, roster) {
    const normExtracted = normalizeRollNo(extracted);
    const normRoster = normalizeRollNo(roster);
    if (!normExtracted || !normRoster) return false;
    if (normExtracted === normRoster) return true;
    if (normExtracted.includes(normRoster) || normRoster.includes(normExtracted)) return true;

    const extractedParts = normExtracted.split('-');
    const rosterParts = normRoster.split('-');
    if (extractedParts.length === 2 && rosterParts.length === 2) {
      if (extractedParts[0] === rosterParts[0]) {
        if (
          extractedParts[1] === rosterParts[1] ||
          extractedParts[1].includes(rosterParts[1]) ||
          rosterParts[1].includes(extractedParts[1])
        ) {
          return true;
        }
      }
    }
    return false;
  }

  function checkEntryStatus(entry) {
    const roll = normalizeRollNo(entry.roll_no || '');
    const name = (entry.name || '').trim().toUpperCase();

    if (!roll && !name) return { matched: false, type: 'empty' };

    if (roll && rosterRolls.some((r) => rollsMatch(roll, r))) {
      return { matched: true, type: 'roll_no' };
    }

    if (name) {
      if (rosterNames.includes(name)) return { matched: true, type: 'name' };
      // Partial match fallback
      const match = rosterNames.find(rn => rn.includes(name) || name.includes(rn));
      if (match) return { matched: true, type: 'partial_name' };
    }

    return { matched: false, type: 'unmatched' };
  }

  function recalculateStats() {
    let matchedCount = 0;
    activeEntries.forEach((entry) => {
      if (checkEntryStatus(entry).matched) {
        matchedCount++;
      }
    });

    const totalVal = document.getElementById('statTotalVal');
    const matchedVal = document.getElementById('statMatchedVal');
    const unmatchedVal = document.getElementById('statUnmatchedVal');

    if (totalVal) totalVal.textContent = activeEntries.length;
    if (matchedVal) matchedVal.textContent = matchedCount;
    if (unmatchedVal) unmatchedVal.textContent = activeEntries.length - matchedCount;
  }

  function renderAssignmentTabs(assignments, activeIndex) {
    if (assignments.length <= 1) return '';

    const tabs = assignments.map((a, i) => {
      const active = i === activeIndex ? 'active' : '';
      return `<button type="button" class="assignment-tab ${active}" data-idx="${i}">
        ${escapeHtml(a.name)} <span class="tab-count">(${a.count})</span>
      </button>`;
    }).join('');

    return `<div class="assignment-tabs">${tabs}</div>`;
  }

  function renderInteractiveTable(filterQuery = '') {
    const tbody = document.querySelector('#previewTableBody');
    if (!tbody) return;

    tbody.innerHTML = '';
    const query = filterQuery.trim().toUpperCase();

    activeEntries.forEach((entry, idx) => {
      const rollValue = entry.roll_no || '';
      const nameValue = entry.name || '';
      const displayId = rollValue || nameValue || '';
      const markValue = entry.mark !== undefined ? entry.mark : '';

      // Apply search filter
      if (query && !String(displayId).toUpperCase().includes(query) && !String(markValue).includes(query)) {
        return;
      }

      const status = checkEntryStatus(entry);
      const statusClass = status.matched ? 'badge-matched' : 'badge-unmatched';
      const statusText = status.matched ? '✓ Matched' : '✗ Unmatched';

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td style="width: 120px;">
          <span class="status-badge ${statusClass}">${statusText}</span>
        </td>
        <td>
          <input type="text" class="table-input id-input" value="${escapeHtml(String(displayId))}" 
                 placeholder="Roll No or Name" data-idx="${idx}">
        </td>
        <td style="width: 100px;">
          <input type="number" class="table-input mark-input" value="${escapeHtml(String(markValue))}" 
                 placeholder="Mark" data-idx="${idx}">
        </td>
        <td style="width: 50px; text-align: center;">
          <button type="button" class="btn-delete-row" data-idx="${idx}" title="Delete Row">✕</button>
        </td>
      `;

      // Wire up input changes
      const idInput = tr.querySelector('.id-input');
      const markInput = tr.querySelector('.mark-input');
      const deleteBtn = tr.querySelector('.btn-delete-row');

      idInput.addEventListener('input', (e) => {
        const val = e.target.value.trim();
        if (/^[0-9]/.test(val) || val.includes('-')) {
          activeEntries[idx].roll_no = val;
          delete activeEntries[idx].name;
        } else {
          activeEntries[idx].name = val;
          delete activeEntries[idx].roll_no;
        }

        const newStatus = checkEntryStatus(activeEntries[idx]);
        const badge = tr.querySelector('.status-badge');
        badge.className = `status-badge ${newStatus.matched ? 'badge-matched' : 'badge-unmatched'}`;
        badge.textContent = newStatus.matched ? '✓ Matched' : '✗ Unmatched';
        recalculateStats();
      });

      markInput.addEventListener('input', (e) => {
        const val = e.target.value.trim();
        activeEntries[idx].mark = val !== '' ? Number(val) : '';
      });

      deleteBtn.addEventListener('click', () => {
        activeEntries.splice(idx, 1);
        renderInteractiveTable(filterQuery);
        recalculateStats();
      });

      tbody.appendChild(tr);
    });

    if (tbody.children.length === 0) {
      tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 24px;">No matching entries found</td></tr>`;
    }
  }

  function renderPreview(result) {
    const assignments = result.assignments || [];
    if (assignments.length === 0) {
      showError('No entries could be extracted from the image.');
      return;
    }

    rosterRolls = (result.roster_entries?.rolls || []).map((r) => normalizeRollNo(r));
    rosterNames = (result.roster_entries?.names || []).map(n => String(n).toUpperCase().trim());
    selectedColumnLetter = result.column_letter || '';
    excelFileNameStr = result.excel_name || '';

    resultPanel.innerHTML = `
      <div class="results-card results-card--info" id="confirmCard">
        <div class="results-header">
          <div class="results-icon results-icon--info">👁</div>
          <div>
            <div class="results-title">Review & Correct Marks</div>
            <div class="results-subtitle">${escapeHtml(excelFileNameStr)} · Column ${escapeHtml(selectedColumnLetter)} · ${result.roster_count} roster students</div>
          </div>
        </div>

        <div id="tabContainer"></div>

        <div class="stats-grid">
          <div class="stat-box">
            <div class="stat-value stat-value--violet" id="statTotalVal">0</div>
            <div class="stat-label">Total</div>
          </div>
          <div class="stat-box">
            <div class="stat-value stat-value--emerald" id="statMatchedVal">0</div>
            <div class="stat-label">Matched</div>
          </div>
          <div class="stat-box">
            <div class="stat-value stat-value--rose" id="statUnmatchedVal">0</div>
            <div class="stat-label">Unmatched</div>
          </div>
        </div>

        <div class="table-controls">
          <input type="text" id="tableSearch" class="table-search-input" placeholder="🔍 Search by roll or mark...">
          <button type="button" class="btn-add-student" id="addStudentBtn">✚ Add Student</button>
        </div>

        <div class="preview-table-wrap">
          <table class="preview-table">
            <thead>
              <tr>
                <th>Status</th>
                <th>Roll Number / Name</th>
                <th>Mark</th>
                <th style="text-align: center;">Del</th>
              </tr>
            </thead>
            <tbody id="previewTableBody"></tbody>
          </table>
        </div>

        <div class="warning-banner" style="margin-top: 20px;">
          <strong>💡 Tip:</strong> You can edit any roll number, name, or mark directly in the table before saving. Unmatched students will not be written.
        </div>

        <div class="action-row">
          <button type="button" class="btn-secondary" id="cancelBtn">Cancel</button>
          <button type="button" class="btn-confirm" id="confirmBtn">Write Selected Column</button>
        </div>
      </div>`;

    resultPanel.classList.add('visible');
    setStep(2);

    let activeIdx = 0;
    const tabContainer = document.getElementById('tabContainer');
    
    const updateAssignmentData = (idx) => {
      activeIdx = idx;
      activeEntries = JSON.parse(JSON.stringify(assignments[idx].entries || []));
      
      if (tabContainer) {
        tabContainer.innerHTML = renderAssignmentTabs(assignments, activeIdx);
        tabContainer.querySelectorAll('.assignment-tab').forEach((tab) => {
          tab.addEventListener('click', () => {
            updateAssignmentData(parseInt(tab.dataset.idx, 10));
          });
        });
      }

      renderInteractiveTable();
      recalculateStats();
    };

    updateAssignmentData(0);

    const searchInput = document.getElementById('tableSearch');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        renderInteractiveTable(e.target.value);
      });
    }

    const addBtn = document.getElementById('addStudentBtn');
    if (addBtn) {
      addBtn.addEventListener('click', () => {
        activeEntries.push({ roll_no: '', mark: '' });
        renderInteractiveTable(searchInput ? searchInput.value : '');
        recalculateStats();

        const rows = document.querySelectorAll('#previewTableBody tr');
        if (rows.length > 0) {
          const lastRow = rows[rows.length - 1];
          const input = lastRow.querySelector('.id-input');
          if (input) input.focus();
        }
      });
    }

    document.getElementById('cancelBtn').addEventListener('click', () => {
      resultPanel.innerHTML = `
        <div class="results-card results-card--warning">
          <div class="results-header">
            <div class="results-icon results-icon--warning">⊘</div>
            <div>
              <div class="results-title">Cancelled</div>
              <div class="results-subtitle">No changes were made to your Excel file.</div>
            </div>
          </div>
        </div>`;
      setStep(0);
    });

    document.getElementById('confirmBtn').addEventListener('click', () => writeToExcel());
  }

  function renderSuccess(result) {
    const unmatched = result.unmatched || [];
    let unmatchedHtml = '';
    if (unmatched.length > 0) {
      const items = unmatched
        .map((e) => {
          const id = e.roll_no || e.name || '?';
          return `<div class="unmatched-item">${escapeHtml(String(id))} → ${escapeHtml(String(e.mark))}</div>`;
        })
        .join('');
      unmatchedHtml = `
        <div class="unmatched-list">
          <div class="unmatched-list__title">Could not match to roster (${unmatched.length})</div>
          ${items}
        </div>`;
    }

    resultPanel.innerHTML = `
      <div class="results-card results-card--success">
        <div class="results-header">
          <div class="results-icon results-icon--success">✓</div>
          <div>
            <div class="results-title">Excel updated successfully</div>
            <div class="results-subtitle">${escapeHtml(result.excel_name)} · Column ${escapeHtml(result.column_letter || '')}</div>
          </div>
        </div>

        <div class="stats-grid">
          <div class="stat-box">
            <div class="stat-value stat-value--violet">${result.total_extracted}</div>
            <div class="stat-label">Total Sent</div>
          </div>
          <div class="stat-box">
            <div class="stat-value stat-value--emerald">${result.matched}</div>
            <div class="stat-label">Written</div>
          </div>
          <div class="stat-box">
            <div class="stat-value stat-value--rose">${unmatched.length}</div>
            <div class="stat-label">Skipped</div>
          </div>
        </div>

        ${unmatchedHtml}

        <div class="action-row">
          <a href="${result.download_url}" download="${result.download_name}" class="btn-download">
            ⬇ Download Graded Excel
          </a>
        </div>
      </div>`;

    resultPanel.classList.add('visible');
    setStep(3);

    const link = resultPanel.querySelector('.btn-download');
    if (link) link.click();
  }

  async function writeToExcel() {
    const filteredEntries = activeEntries.filter(e => {
      const roll = (e.roll_no || '').trim();
      const name = (e.name || '').trim();
      return roll !== '' || name !== '';
    });

    if (filteredEntries.length === 0) {
      showError('Cannot submit empty sheet. Please add at least one roll number and mark.');
      return;
    }

    setLoading(true);
    setStep(2);
    const titleEl = resultPanel.querySelector('#confirmCard .results-title');
    if (titleEl) titleEl.textContent = 'Writing to Excel...';

    try {
      const response = await fetch('/process', {
        method: 'POST',
        body: buildFormData(true, filteredEntries),
      });
      const result = await response.json();

      if (!response.ok) {
        showError(result.error || 'Failed to write to Excel.');
        return;
      }

      renderSuccess(result);
    } catch (err) {
      showError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    if (selectedFiles.length === 0) {
      showError('Please upload at least one assignment photo.');
      return;
    }
    if (!excelInput.files[0]) {
      showError('Please upload your roster Excel file.');
      return;
    }
    if (columnSelect.value === 'custom' && !getSelectedColumn()) {
      showError('Please enter a column letter (e.g. J, K, AA).');
      return;
    }

    setLoading(true);
    setStep(1);
    resultPanel.classList.remove('visible');

    try {
      const response = await fetch('/process', {
        method: 'POST',
        body: buildFormData(false),
      });
      const result = await response.json();

      if (!response.ok) {
        showError(result.error || 'Processing failed.');
        setStep(0);
        return;
      }

      if (result.needs_confirmation) {
        renderPreview(result);
      } else {
        renderSuccess(result);
      }
    } catch (err) {
      showError('Network error. Please try again.');
      setStep(0);
    } finally {
      setLoading(false);
    }
  });
})();
