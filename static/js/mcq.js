/**
 * mcq.js — Quiz MCQ Auto-Checker Frontend
 * ─────────────────────────────────────────
 * Handles the MCQ quiz grading mode: PDF upload, answer key input,
 * processing, preview, and confirmation flows.
 */
(function () {
  'use strict';

  // ─── DOM Elements ──────────────────────────────────
  const modeToggle = document.getElementById('modeToggle');
  const assignmentMode = document.getElementById('assignmentMode');
  const mcqMode = document.getElementById('mcqMode');
  const modeBtnAssignment = document.getElementById('modeBtnAssignment');
  const modeBtnMcq = document.getElementById('modeBtnMcq');

  const mcqForm = document.getElementById('mcqForm');
  const mcqResultPanel = document.getElementById('mcqResultPanel');
  const mcqSubmitBtn = document.getElementById('mcqSubmitBtn');
  const mcqBtnText = mcqSubmitBtn ? mcqSubmitBtn.querySelector('.btn-text') : null;

  const mcqPdfInput = document.getElementById('mcqPdf');
  const mcqExcelInput = document.getElementById('mcqExcel');
  const mcqPdfZone = document.getElementById('mcqPdfZone');
  const mcqExcelZone = document.getElementById('mcqExcelZone');
  const mcqPdfFileName = document.getElementById('mcqPdfFileName');
  const mcqExcelFileName = document.getElementById('mcqExcelFileName');

  const answerKeyInput = document.getElementById('answerKeyInput');
  const answerKeyCount = document.getElementById('answerKeyCount');
  const mcqColumnSelect = document.getElementById('mcqColumn');
  const mcqCustomColumnWrap = document.getElementById('mcqCustomColumnWrap');
  const mcqCustomColumnInput = document.getElementById('mcqCustomColumn');

  const mcqSteps = document.querySelectorAll('.mcq-step-item');

  // Guard — don't run if MCQ elements don't exist (page hasn't loaded yet)
  if (!mcqForm || !mcqSubmitBtn) return;

  // ─── State ─────────────────────────────────────────
  let mcqStudentEntries = [];   // Array of student results for editing
  let mcqRosterRolls = [];      // Uppercase roll numbers from Quiz sheet
  let mcqRosterNames = [];
  let mcqColumnLetter = '';
  let mcqExcelNameStr = '';
  let mcqAnswerKeyDict = {};
  let mcqTotalQuestions = 0;

  // ─── Mode Toggle ──────────────────────────────────
  if (modeBtnAssignment && modeBtnMcq) {
    modeBtnAssignment.addEventListener('click', () => switchMode('assignment'));
    modeBtnMcq.addEventListener('click', () => switchMode('mcq'));
  }

  function switchMode(mode) {
    if (mode === 'assignment') {
      assignmentMode.classList.remove('hidden');
      mcqMode.classList.add('hidden');
      modeBtnAssignment.classList.add('active');
      modeBtnMcq.classList.remove('active');
      // Show assignment steps, hide MCQ steps
      document.querySelector('.steps-bar').classList.remove('hidden');
      document.querySelector('.mcq-steps-bar').classList.add('hidden');
      // Hide MCQ results when switching
      mcqResultPanel.classList.remove('visible');
      mcqResultPanel.innerHTML = '';
    } else {
      assignmentMode.classList.add('hidden');
      mcqMode.classList.remove('hidden');
      modeBtnAssignment.classList.remove('active');
      modeBtnMcq.classList.add('active');
      // Show MCQ steps, hide assignment steps
      document.querySelector('.steps-bar').classList.add('hidden');
      document.querySelector('.mcq-steps-bar').classList.remove('hidden');
      // Hide assignment results when switching
      const assignResultPanel = document.getElementById('resultPanel');
      if (assignResultPanel) {
        assignResultPanel.classList.remove('visible');
        assignResultPanel.innerHTML = '';
      }
    }
  }

  // ─── Step Indicator ───────────────────────────────
  function setMcqStep(activeIndex) {
    mcqSteps.forEach((step, i) => {
      step.classList.remove('active', 'done');
      if (i < activeIndex) step.classList.add('done');
      else if (i === activeIndex) step.classList.add('active');
    });
  }

  // ─── Dropzone: PDF ────────────────────────────────
  if (mcqPdfZone && mcqPdfInput) {
    mcqPdfZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      mcqPdfZone.classList.add('dragover');
    });
    mcqPdfZone.addEventListener('dragleave', () => mcqPdfZone.classList.remove('dragover'));
    mcqPdfZone.addEventListener('drop', (e) => {
      e.preventDefault();
      mcqPdfZone.classList.remove('dragover');
      if (e.dataTransfer.files.length) {
        mcqPdfInput.files = e.dataTransfer.files;
        updateMcqPdfName();
      }
    });
    mcqPdfInput.addEventListener('change', updateMcqPdfName);
  }

  function updateMcqPdfName() {
    if (mcqPdfInput.files && mcqPdfInput.files[0]) {
      mcqPdfZone.classList.add('has-file');
      mcqPdfFileName.textContent = mcqPdfInput.files[0].name;
    } else {
      mcqPdfZone.classList.remove('has-file');
      mcqPdfFileName.textContent = '';
    }
  }

  // ─── Dropzone: Excel ──────────────────────────────
  if (mcqExcelZone && mcqExcelInput) {
    mcqExcelZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      mcqExcelZone.classList.add('dragover');
    });
    mcqExcelZone.addEventListener('dragleave', () => mcqExcelZone.classList.remove('dragover'));
    mcqExcelZone.addEventListener('drop', (e) => {
      e.preventDefault();
      mcqExcelZone.classList.remove('dragover');
      if (e.dataTransfer.files.length) {
        mcqExcelInput.files = e.dataTransfer.files;
        updateMcqExcelName();
      }
    });
    mcqExcelInput.addEventListener('change', updateMcqExcelName);
  }

  function updateMcqExcelName() {
    if (mcqExcelInput.files && mcqExcelInput.files[0]) {
      mcqExcelZone.classList.add('has-file');
      mcqExcelFileName.textContent = mcqExcelInput.files[0].name;
    } else {
      mcqExcelZone.classList.remove('has-file');
      mcqExcelFileName.textContent = '';
    }
  }

  // ─── Answer Key Live Parsing ──────────────────────
  if (answerKeyInput) {
    answerKeyInput.addEventListener('input', updateAnswerKeyCount);
  }

  function parseAnswerKeyLocally(text) {
    text = text.trim();
    if (!text) return {};

    const key = {};
    // Try numbered format: "1:A" or "1.A" or "1)A"
    const numbered = [...text.matchAll(/(\d+)\s*[:\.\)\-]\s*([A-Ea-e])/gi)];
    if (numbered.length > 0) {
      numbered.forEach(m => {
        key[parseInt(m[1])] = m[2].toUpperCase();
      });
      return key;
    }

    // Fallback: just letters
    const letters = [...text.matchAll(/[A-Ea-e]/gi)];
    if (letters.length > 0) {
      letters.forEach((m, i) => {
        key[i + 1] = m[0].toUpperCase();
      });
      return key;
    }

    return {};
  }

  function updateAnswerKeyCount() {
    const parsed = parseAnswerKeyLocally(answerKeyInput.value);
    const count = Object.keys(parsed).length;
    mcqTotalQuestions = count;
    mcqAnswerKeyDict = parsed;

    if (answerKeyCount) {
      if (count > 0) {
        answerKeyCount.textContent = `${count} question${count > 1 ? 's' : ''} detected`;
        answerKeyCount.classList.add('visible');
      } else {
        answerKeyCount.textContent = '';
        answerKeyCount.classList.remove('visible');
      }
    }
  }

  // ─── Column Select ────────────────────────────────
  if (mcqColumnSelect) {
    mcqColumnSelect.addEventListener('change', () => {
      const isCustom = mcqColumnSelect.value === 'custom';
      mcqCustomColumnWrap.classList.toggle('hidden', !isCustom);
      if (isCustom && mcqCustomColumnInput) mcqCustomColumnInput.focus();
    });
  }

  function getMcqColumn() {
    if (mcqColumnSelect.value === 'custom') {
      return mcqCustomColumnInput.value.trim().toUpperCase();
    }
    return mcqColumnSelect.value;
  }

  // ─── Loading State ────────────────────────────────
  function setMcqLoading(loading, statusText) {
    mcqSubmitBtn.disabled = loading;
    mcqSubmitBtn.classList.toggle('loading', loading);
    if (mcqBtnText) {
      mcqBtnText.textContent = loading ? (statusText || 'Processing PDF...') : 'Grade MCQ Quiz';
    }
  }

  // ─── Helper ───────────────────────────────────────
  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // ─── Error Display ────────────────────────────────
  function showMcqError(message) {
    setMcqStep(2);
    mcqResultPanel.innerHTML = `
      <div class="results-card results-card--error">
        <div class="results-header">
          <div class="results-icon results-icon--error">✕</div>
          <div>
            <div class="results-title">Something went wrong</div>
            <div class="results-subtitle">${escapeHtml(message)}</div>
          </div>
        </div>
      </div>`;
    mcqResultPanel.classList.add('visible');
  }

  // ─── Check if roll matches roster ─────────────────
  function checkMcqRollStatus(rollNo) {
    const roll = (rollNo || '').trim().toUpperCase();
    if (!roll || roll === 'UNKNOWN') return { matched: false };
    if (mcqRosterRolls.includes(roll)) return { matched: true };
    // Partial match
    const partial = mcqRosterRolls.find(r => r.includes(roll) || roll.includes(r));
    if (partial) return { matched: true };
    return { matched: false };
  }

  // ─── Recalculate MCQ Stats ────────────────────────
  function recalcMcqStats() {
    let matchedCount = 0;
    mcqStudentEntries.forEach(s => {
      if (checkMcqRollStatus(s.roll_no).matched) matchedCount++;
    });

    const totalEl = document.getElementById('mcqStatTotal');
    const matchedEl = document.getElementById('mcqStatMatched');
    const unmatchedEl = document.getElementById('mcqStatUnmatched');
    const avgEl = document.getElementById('mcqStatAvg');

    if (totalEl) totalEl.textContent = mcqStudentEntries.length;
    if (matchedEl) matchedEl.textContent = matchedCount;
    if (unmatchedEl) unmatchedEl.textContent = mcqStudentEntries.length - matchedCount;
    if (avgEl) {
      const marks = mcqStudentEntries.map(s => s.mark || 0);
      const avg = marks.length > 0 ? (marks.reduce((a, b) => a + b, 0) / marks.length).toFixed(1) : '0';
      avgEl.textContent = avg;
    }
  }

  // ─── Render MCQ Results Table ─────────────────────
  function renderMcqTable(filterQuery = '') {
    const tbody = document.getElementById('mcqTableBody');
    if (!tbody) return;

    tbody.innerHTML = '';
    const query = filterQuery.trim().toUpperCase();

    mcqStudentEntries.forEach((student, idx) => {
      const rollValue = student.roll_no || 'UNKNOWN';
      const markValue = student.mark !== undefined ? student.mark : 0;
      const totalQ = student.total || mcqTotalQuestions;

      // Filter
      if (query && !String(rollValue).toUpperCase().includes(query) && !String(markValue).includes(query)) {
        return;
      }

      const status = checkMcqRollStatus(rollValue);
      const statusClass = status.matched ? 'badge-matched' : 'badge-unmatched';
      const statusText = status.matched ? '✓ Matched' : '✗ Unmatched';

      const tr = document.createElement('tr');
      tr.className = 'mcq-row';

      // Build answer detail cells
      const detail = student.detail || [];
      let answersPreview = '';
      if (detail.length > 0) {
        const correctCount = detail.filter(d => d.is_correct).length;
        answersPreview = `<span class="mcq-score-badge">${correctCount}/${detail.length}</span>`;
      }

      tr.innerHTML = `
        <td style="width: 100px;">
          <span class="status-badge ${statusClass}">${statusText}</span>
        </td>
        <td>
          <input type="text" class="table-input mcq-roll-input" value="${escapeHtml(String(rollValue))}" 
                 placeholder="Roll Number" data-idx="${idx}">
        </td>
        <td style="width: 80px;">
          <input type="number" class="table-input mcq-mark-input" value="${markValue}" 
                 placeholder="Mark" data-idx="${idx}" min="0" max="${totalQ}">
        </td>
        <td style="width: 80px; text-align: center;">
          ${answersPreview}
        </td>
        <td style="width: 50px; text-align: center;">
          <button type="button" class="btn-expand-answers" data-idx="${idx}" title="View answers">▼</button>
        </td>
        <td style="width: 40px; text-align: center;">
          <button type="button" class="btn-delete-row" data-idx="${idx}" title="Delete">✕</button>
        </td>
      `;

      // Wire up inputs
      const rollInput = tr.querySelector('.mcq-roll-input');
      const markInput = tr.querySelector('.mcq-mark-input');
      const expandBtn = tr.querySelector('.btn-expand-answers');
      const deleteBtn = tr.querySelector('.btn-delete-row');

      rollInput.addEventListener('input', (e) => {
        mcqStudentEntries[idx].roll_no = e.target.value.trim();
        const newStatus = checkMcqRollStatus(mcqStudentEntries[idx].roll_no);
        const badge = tr.querySelector('.status-badge');
        badge.className = `status-badge ${newStatus.matched ? 'badge-matched' : 'badge-unmatched'}`;
        badge.textContent = newStatus.matched ? '✓ Matched' : '✗ Unmatched';
        recalcMcqStats();
      });

      markInput.addEventListener('input', (e) => {
        mcqStudentEntries[idx].mark = e.target.value !== '' ? Number(e.target.value) : 0;
      });

      expandBtn.addEventListener('click', () => {
        const existingDetail = tr.nextElementSibling;
        if (existingDetail && existingDetail.classList.contains('mcq-detail-row')) {
          existingDetail.remove();
          expandBtn.textContent = '▼';
          return;
        }
        expandBtn.textContent = '▲';
        const detailRow = document.createElement('tr');
        detailRow.className = 'mcq-detail-row';
        detailRow.innerHTML = `<td colspan="6">${renderAnswerDetail(student)}</td>`;
        tr.after(detailRow);
      });

      deleteBtn.addEventListener('click', () => {
        mcqStudentEntries.splice(idx, 1);
        renderMcqTable(filterQuery);
        recalcMcqStats();
      });

      tbody.appendChild(tr);
    });

    if (tbody.children.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--text-muted); padding: 24px;">No students found</td></tr>`;
    }
  }

  // ─── Render Answer Detail (expandable) ─────────────
  function renderAnswerDetail(student) {
    const detail = student.detail || [];
    if (detail.length === 0) return '<span style="color: var(--text-muted);">No answer details available</span>';

    let html = '<div class="mcq-answer-grid">';
    detail.forEach(d => {
      const cls = d.is_correct ? 'mcq-ans-correct' : (d.student === 'X' ? 'mcq-ans-skip' : 'mcq-ans-wrong');
      html += `
        <div class="mcq-ans-cell ${cls}">
          <div class="mcq-ans-qnum">Q${d.q}</div>
          <div class="mcq-ans-student">${escapeHtml(d.student)}</div>
          ${!d.is_correct ? `<div class="mcq-ans-correct-label">${escapeHtml(d.correct)}</div>` : ''}
        </div>`;
    });
    html += '</div>';
    return html;
  }

  // ─── Render MCQ Preview ───────────────────────────
  function renderMcqPreview(result) {
    const students = result.students || [];
    const errors = result.errors || [];
    const summary = result.summary || {};

    if (students.length === 0 && errors.length === 0) {
      showMcqError('No students could be extracted from the PDF.');
      return;
    }

    mcqRosterRolls = (result.roster_entries?.rolls || []).map(r => String(r).toUpperCase().trim());
    mcqRosterNames = (result.roster_entries?.names || []).map(n => String(n).toUpperCase().trim());
    mcqColumnLetter = result.column_letter || '';
    mcqExcelNameStr = result.excel_name || '';
    mcqTotalQuestions = result.total_questions || 0;
    mcqAnswerKeyDict = result.answer_key || {};

    // Deep clone students for editing
    mcqStudentEntries = JSON.parse(JSON.stringify(students));

    let errorsHtml = '';
    if (errors.length > 0) {
      const errItems = errors.map(e =>
        `<div class="mcq-error-item">Page ${e.page}: ${escapeHtml(e.error)}</div>`
      ).join('');
      errorsHtml = `
        <div class="mcq-errors-banner">
          <strong>⚠ ${errors.length} page(s) had errors:</strong>
          ${errItems}
        </div>`;
    }

    mcqResultPanel.innerHTML = `
      <div class="results-card results-card--info" id="mcqConfirmCard">
        <div class="results-header">
          <div class="results-icon results-icon--info">📋</div>
          <div>
            <div class="results-title">MCQ Results — Review & Confirm</div>
            <div class="results-subtitle">
              ${escapeHtml(mcqExcelNameStr)} · Quiz Sheet · Column ${escapeHtml(mcqColumnLetter)} 
              · ${mcqTotalQuestions} questions · ${result.roster_count} roster students
            </div>
          </div>
        </div>

        ${errorsHtml}

        <div class="stats-grid stats-grid--4">
          <div class="stat-box">
            <div class="stat-value stat-value--violet" id="mcqStatTotal">${students.length}</div>
            <div class="stat-label">Students</div>
          </div>
          <div class="stat-box">
            <div class="stat-value stat-value--emerald" id="mcqStatMatched">0</div>
            <div class="stat-label">Matched</div>
          </div>
          <div class="stat-box">
            <div class="stat-value stat-value--rose" id="mcqStatUnmatched">0</div>
            <div class="stat-label">Unmatched</div>
          </div>
          <div class="stat-box">
            <div class="stat-value stat-value--amber" id="mcqStatAvg">${summary.avg_mark || 0}</div>
            <div class="stat-label">Avg Mark</div>
          </div>
        </div>

        <div class="mcq-summary-row">
          <div class="mcq-summary-pill">
            <span class="mcq-summary-label">Highest</span>
            <span class="mcq-summary-value mcq-summary-value--high">${summary.max_mark || 0}/${mcqTotalQuestions}</span>
          </div>
          <div class="mcq-summary-pill">
            <span class="mcq-summary-label">Lowest</span>
            <span class="mcq-summary-value mcq-summary-value--low">${summary.min_mark || 0}/${mcqTotalQuestions}</span>
          </div>
          <div class="mcq-summary-pill">
            <span class="mcq-summary-label">Processed</span>
            <span class="mcq-summary-value">${summary.processed || 0}/${summary.total_pages || 0} pages</span>
          </div>
        </div>

        <div class="table-controls">
          <input type="text" id="mcqTableSearch" class="table-search-input" placeholder="🔍 Search by roll number...">
        </div>

        <div class="preview-table-wrap mcq-table-wrap">
          <table class="preview-table mcq-table">
            <thead>
              <tr>
                <th>Status</th>
                <th>Roll Number</th>
                <th>Mark</th>
                <th>Score</th>
                <th style="text-align: center;">Detail</th>
                <th style="text-align: center;">Del</th>
              </tr>
            </thead>
            <tbody id="mcqTableBody"></tbody>
          </table>
        </div>

        <div class="warning-banner" style="margin-top: 20px;">
          <strong>💡 Tip:</strong> Click ▼ on any row to see the full answer breakdown (correct vs student answer). 
          You can edit roll numbers and marks before saving. Only matched students will be written to the Quiz sheet.
        </div>

        <div class="action-row">
          <button type="button" class="btn-secondary" id="mcqCancelBtn">Cancel</button>
          <button type="button" class="btn-confirm" id="mcqConfirmBtn">Write to Quiz Sheet</button>
        </div>
      </div>`;

    mcqResultPanel.classList.add('visible');
    setMcqStep(2);

    // Render table
    renderMcqTable();
    recalcMcqStats();

    // Search
    const searchInput = document.getElementById('mcqTableSearch');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        renderMcqTable(e.target.value);
      });
    }

    // Cancel
    document.getElementById('mcqCancelBtn').addEventListener('click', () => {
      mcqResultPanel.innerHTML = `
        <div class="results-card results-card--warning">
          <div class="results-header">
            <div class="results-icon results-icon--warning">⊘</div>
            <div>
              <div class="results-title">Cancelled</div>
              <div class="results-subtitle">No changes were made to your Excel file.</div>
            </div>
          </div>
        </div>`;
      setMcqStep(0);
    });

    // Confirm
    document.getElementById('mcqConfirmBtn').addEventListener('click', () => writeMcqToExcel());
  }

  // ─── Write to Excel ───────────────────────────────
  async function writeMcqToExcel() {
    const validEntries = mcqStudentEntries.filter(s => {
      const roll = (s.roll_no || '').trim();
      return roll !== '' && roll !== 'UNKNOWN';
    });

    if (validEntries.length === 0) {
      showMcqError('No valid students to write. Make sure roll numbers are filled in.');
      return;
    }

    setMcqLoading(true, 'Writing to Excel...');
    setMcqStep(2);
    const titleEl = mcqResultPanel.querySelector('#mcqConfirmCard .results-title');
    if (titleEl) titleEl.textContent = 'Writing quiz marks to Excel...';

    try {
      const fd = new FormData();
      fd.append('excel', mcqExcelInput.files[0]);
      fd.append('column', getMcqColumn());
      fd.append('entries', JSON.stringify(validEntries.map(s => ({
        roll_no: s.roll_no,
        mark: s.mark,
      }))));

      const response = await fetch('/confirm-mcq', {
        method: 'POST',
        body: fd,
      });
      const result = await response.json();

      if (!response.ok) {
        showMcqError(result.error || 'Failed to write to Excel.');
        return;
      }

      renderMcqSuccess(result);
    } catch (err) {
      showMcqError('Network error. Please try again.');
    } finally {
      setMcqLoading(false);
    }
  }

  // ─── Render Success ───────────────────────────────
  function renderMcqSuccess(result) {
    const unmatched = result.unmatched || [];
    let unmatchedHtml = '';
    if (unmatched.length > 0) {
      const items = unmatched.map(e => {
        const id = e.roll_no || '?';
        return `<div class="unmatched-item">${escapeHtml(String(id))} → ${escapeHtml(String(e.mark))}</div>`;
      }).join('');
      unmatchedHtml = `
        <div class="unmatched-list">
          <div class="unmatched-list__title">Could not match to roster (${unmatched.length})</div>
          ${items}
        </div>`;
    }

    mcqResultPanel.innerHTML = `
      <div class="results-card results-card--success">
        <div class="results-header">
          <div class="results-icon results-icon--success">✓</div>
          <div>
            <div class="results-title">Quiz marks written successfully!</div>
            <div class="results-subtitle">${escapeHtml(result.excel_name)} · Quiz Sheet · Column ${escapeHtml(result.column_letter || '')}</div>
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

    mcqResultPanel.classList.add('visible');
    setMcqStep(3);

    // Auto-download
    const link = mcqResultPanel.querySelector('.btn-download');
    if (link) link.click();
  }

  // ─── Form Submit ──────────────────────────────────
  mcqForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    if (!mcqPdfInput.files || !mcqPdfInput.files[0]) {
      showMcqError('Please upload a scanned PDF of the class test.');
      return;
    }
    if (!mcqExcelInput.files || !mcqExcelInput.files[0]) {
      showMcqError('Please upload your roster Excel file.');
      return;
    }

    const keyText = answerKeyInput.value.trim();
    if (!keyText) {
      showMcqError('Please enter the answer key (e.g. 1:A, 2:B, 3:C).');
      return;
    }

    const parsed = parseAnswerKeyLocally(keyText);
    if (Object.keys(parsed).length === 0) {
      showMcqError('Could not parse the answer key. Use format: 1:A, 2:B, 3:C');
      return;
    }

    if (mcqColumnSelect.value === 'custom' && !getMcqColumn()) {
      showMcqError('Please enter a column letter for the Quiz sheet.');
      return;
    }

    setMcqLoading(true, 'Processing PDF — this may take a minute...');
    setMcqStep(1);
    mcqResultPanel.classList.remove('visible');

    try {
      const fd = new FormData();
      fd.append('pdf', mcqPdfInput.files[0]);
      fd.append('excel', mcqExcelInput.files[0]);
      fd.append('answer_key', keyText);
      fd.append('column', getMcqColumn());

      const response = await fetch('/process-mcq', {
        method: 'POST',
        body: fd,
      });
      const result = await response.json();

      if (!response.ok) {
        showMcqError(result.error || 'Processing failed.');
        setMcqStep(0);
        return;
      }

      renderMcqPreview(result);
    } catch (err) {
      showMcqError('Network error. Please try again.');
      setMcqStep(0);
    } finally {
      setMcqLoading(false);
    }
  });

})();
