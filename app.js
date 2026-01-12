// Month codes mapping - Academic year order (Aug to Jul)
const MONTH_CODES = ['J', 'F', 'M', 'A', 'Y', 'U', 'L', 'G', 'S', 'O', 'N', 'D'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Academic year months order (Aug-Jul)
const ACADEMIC_MONTH_CODES = ['G', 'S', 'O', 'N', 'D', 'J', 'F', 'M', 'A', 'Y', 'U', 'L'];
const ACADEMIC_MONTH_NAMES = ['Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul'];

// DOM Elements
const elements = {
  labelToggle: document.getElementById('label-toggle'),
  labelMenu: document.getElementById('label-menu'),
  labelOptions: document.getElementById('label-options'),
  sublabelToggle: document.getElementById('sublabel-toggle'),
  sublabelMenu: document.getElementById('sublabel-menu'),
  sublabelOptions: document.getElementById('sublabel-options'),
  clearFilters: document.getElementById('clear-filters'),
  activityList: document.getElementById('activity-list'),
  yearRow: document.getElementById('year-row'),
  monthRow: document.getElementById('month-row'),
  chartBody: document.getElementById('chart-body'),
  tooltip: document.getElementById('tooltip'),
  tooltipLabel: document.getElementById('tooltip-label'),
  tooltipSublabel: document.getElementById('tooltip-sublabel'),
  tooltipComment: document.getElementById('tooltip-comment'),
  jsonSwitcher: document.getElementById('json-switcher')
};

// State
let scheduleData = null;
let filteredData = null; // Data after filters applied
let activityMap = new Map(); // Map activity name to color
let currentJsonFile = 'schedule.json'; // Default JSON file

// Filter state - Sets of checked values (all checked by default)
let checkedLabels = new Set();
let checkedSublabels = new Set();

// Total columns for academic year (12 months * 2 halves)
const TOTAL_COLUMNS = 24;

/**
 * Parse a time code like "2025-J1" into components
 */
function parseTimeCode(code) {
  if (!code) return null;
  const [year, monthHalf] = code.split('-');
  const monthCode = monthHalf.charAt(0);
  const half = parseInt(monthHalf.charAt(1));
  return {
    year: parseInt(year),
    monthCode: monthCode,
    monthIndex: MONTH_CODES.indexOf(monthCode),
    half: half
  };
}

/**
 * Convert parsed time code to academic year column index (0-23)
 * Academic year: Aug(0-1), Sep(2-3), Oct(4-5), Nov(6-7), Dec(8-9), Jan(10-11), Feb(12-13), Mar(14-15), Apr(16-17), May(18-19), Jun(20-21), Jul(22-23)
 */
function getAcademicIndex(parsed) {
  if (!parsed) return -1;
  const academicMonthIndex = ACADEMIC_MONTH_CODES.indexOf(parsed.monthCode);
  return (academicMonthIndex * 2) + (parsed.half - 1);
}

/**
 * Check if a date is in the first half of academic year (Aug-Dec) or second half (Jan-Jul)
 */
function isFirstHalfOfAcademicYear(monthCode) {
  return ['G', 'S', 'O', 'N', 'D'].includes(monthCode);
}

/**
 * Build the activity color map
 */
function buildActivityMap(activities) {
  activityMap.clear();
  activities.forEach(activity => {
    activityMap.set(activity.name, activity.color);
  });
}

/**
 * Get unique values from entries
 */
function getUniqueValues(entries, field) {
  const values = new Set();
  entries.forEach(entry => {
    if (entry[field]) {
      values.add(entry[field]);
    }
  });
  return Array.from(values).sort();
}

/**
 * Split entries that span across Aug-Jul boundary into two bars
 */
function processEntriesForAcademicYear(entries) {
  const processedEntries = [];

  entries.forEach(entry => {
    if (!entry.start || !entry.end) {
      // No start or no end - keep as is
      processedEntries.push({ ...entry });
      return;
    }

    const startParsed = parseTimeCode(entry.start);
    const endParsed = parseTimeCode(entry.end);

    if (!startParsed || !endParsed) {
      processedEntries.push({ ...entry });
      return;
    }

    const startInFirstHalf = isFirstHalfOfAcademicYear(startParsed.monthCode);
    const endInFirstHalf = isFirstHalfOfAcademicYear(endParsed.monthCode);

    // Check if entry spans across the Aug-Jul boundary
    // This happens when start is in Jan-Jul and end is in Aug-Dec (wrapping around)
    // OR when start year < end year and they're in different halves
    const spansBoundary = (!startInFirstHalf && endInFirstHalf) ||
                          (startParsed.year < endParsed.year && startInFirstHalf !== endInFirstHalf);

    if (spansBoundary && startInFirstHalf && !endInFirstHalf) {
      // Start in Aug-Dec, end in Jan-Jul of next year - this is normal progression, no split needed
      processedEntries.push({ ...entry });
    } else if (spansBoundary && !startInFirstHalf && endInFirstHalf) {
      // Start in Jan-Jul, end in Aug-Dec - spans boundary, need to split
      // First bar: start to Jul (end of academic year)
      processedEntries.push({
        ...entry,
        end: `${startParsed.year}-L2`, // July second half
        _isSplit: true,
        _splitPart: 1
      });
      // Second bar: Aug (start of academic year) to end
      processedEntries.push({
        ...entry,
        start: `${endParsed.year}-G1`, // August first half
        _isSplit: true,
        _splitPart: 2
      });
    } else {
      processedEntries.push({ ...entry });
    }
  });

  return processedEntries;
}

/**
 * Apply filters to the data and return filtered entries
 */
function getFilteredData() {
  if (!scheduleData) return { activities: [], entries: [] };

  // Filter entries based on checked labels and sublabels
  const filteredEntries = scheduleData.entries.filter(entry => {
    const labelVisible = !entry.label || checkedLabels.has(entry.label);
    const sublabelVisible = !entry.sublabel || checkedSublabels.has(entry.sublabel);
    return labelVisible && sublabelVisible;
  });

  // Get activities that have at least one visible entry
  const visibleActivityNames = new Set(filteredEntries.map(e => e.activity));
  const filteredActivities = scheduleData.activities.filter(a => visibleActivityNames.has(a.name));

  return {
    activities: filteredActivities,
    entries: processEntriesForAcademicYear(filteredEntries)
  };
}

/**
 * Render the timeline header (academic year: Aug-Jul)
 */
function renderTimelineHeader() {
  // Clear existing content
  elements.yearRow.innerHTML = '';
  elements.monthRow.innerHTML = '';

  // Single year cell spanning all columns
  const yearCell = document.createElement('div');
  yearCell.className = 'year-cell';
  yearCell.style.width = `calc(var(--cell-width) * ${TOTAL_COLUMNS})`;
  yearCell.textContent = 'Academic Year (Aug - Jul)';
  elements.yearRow.appendChild(yearCell);

  // Render month cells in academic year order (Aug-Jul)
  ACADEMIC_MONTH_NAMES.forEach((month, index) => {
    const monthCell = document.createElement('div');
    monthCell.className = 'month-cell';
    // Add separator class for Dec/Jan boundary
    if (index === 4) { // December is at index 4
      monthCell.classList.add('semester-boundary');
    }
    monthCell.textContent = month;
    elements.monthRow.appendChild(monthCell);
  });
}

/**
 * Get the number of rows needed for an activity based on max row number in entries
 */
function getActivityRowCount(activityName, entries) {
  const activityEntries = entries.filter(e => e.activity === activityName);
  let maxRow = 1;
  activityEntries.forEach(entry => {
    const row = entry.row || 1;
    if (row > maxRow) maxRow = row;
  });
  return maxRow;
}

/**
 * Render the activity sidebar
 */
function renderActivitySidebar() {
  elements.activityList.innerHTML = '';

  filteredData.activities.forEach(activity => {
    const rowCount = getActivityRowCount(activity.name, filteredData.entries);
    const row = document.createElement('div');
    row.className = 'activity-row';
    row.dataset.activity = activity.name;
    row.style.height = `calc(var(--row-height) * ${rowCount})`;

    const nameEl = document.createElement('div');
    nameEl.className = 'activity-name';

    const colorDot = document.createElement('span');
    colorDot.className = 'activity-color';
    colorDot.style.backgroundColor = activity.color;

    const nameText = document.createElement('span');
    nameText.textContent = activity.name;

    nameEl.appendChild(colorDot);
    nameEl.appendChild(nameText);
    row.appendChild(nameEl);
    elements.activityList.appendChild(row);
  });
}

/**
 * Render the chart body with task bars
 */
function renderChartBody() {
  elements.chartBody.innerHTML = '';

  filteredData.activities.forEach(activity => {
    const activityName = activity.name;
    const rowCount = getActivityRowCount(activityName, filteredData.entries);
    const chartRow = document.createElement('div');
    chartRow.className = 'chart-row';
    chartRow.dataset.activity = activityName;
    chartRow.style.height = `calc(var(--row-height) * ${rowCount})`;

    // Add grid cells for visual alignment
    for (let i = 0; i < TOTAL_COLUMNS; i++) {
      const cell = document.createElement('div');
      cell.className = 'grid-cell';
      // Add semester boundary class after December (index 9 = Dec second half)
      if (i === 9) {
        cell.classList.add('semester-boundary');
      }
      chartRow.appendChild(cell);
    }

    // Add task bars for this activity
    const activityEntries = filteredData.entries.filter(e => e.activity === activityName);
    const color = activity.color;

    activityEntries.forEach((entry) => {
      const taskRow = entry.row || 1;

      if (!entry.start && !entry.end) {
        // Full span bar (no start and no end)
        const bar = createFullSpanBar(entry, color, taskRow, rowCount);
        chartRow.appendChild(bar);
      } else if (!entry.start && entry.end) {
        // Deadline marker
        const marker = createDeadlineMarker(entry, color, taskRow, rowCount);
        chartRow.appendChild(marker);
      } else if (entry.start && entry.end) {
        // Duration bar
        const bar = createTaskBar(entry, color, taskRow, rowCount);
        chartRow.appendChild(bar);
      } else if (entry.start && !entry.end) {
        // Start only - span to end
        const bar = createStartOnlyBar(entry, color, taskRow, rowCount);
        chartRow.appendChild(bar);
      }
    });

    elements.chartBody.appendChild(chartRow);
  });
}

/**
 * Calculate vertical position for a task bar based on its row
 */
function getVerticalPosition(taskRow, rowCount) {
  const rowHeight = 50; // matches --row-height
  const barHeight = 28;
  const rowOffset = (taskRow - 1) * rowHeight;
  const centerOffset = (rowHeight - barHeight) / 2;
  return rowOffset + centerOffset;
}

/**
 * Create a task bar element
 */
function createTaskBar(entry, color, taskRow, rowCount) {
  const startParsed = parseTimeCode(entry.start);
  const endParsed = parseTimeCode(entry.end);
  const startIndex = getAcademicIndex(startParsed);
  const endIndex = getAcademicIndex(endParsed);

  const bar = document.createElement('div');
  bar.className = 'task-bar';
  if (entry._isSplit) {
    bar.classList.add('split-bar');
  }
  bar.dataset.label = entry.label || '';
  bar.dataset.sublabel = entry.sublabel || '';
  bar.dataset.comment = entry.comment || '';

  // Calculate position and width
  const cellWidth = 40; // matches --cell-width
  const left = startIndex * cellWidth + 4;
  const width = (endIndex - startIndex + 1) * cellWidth - 8;

  bar.style.left = `${left}px`;
  bar.style.width = `${width}px`;
  bar.style.backgroundColor = color;
  bar.style.top = `${getVerticalPosition(taskRow, rowCount)}px`;
  bar.style.transform = 'none'; // Override the translateY

  // Add label text inside bar if wide enough (at least 60px to show some text)
  if (width >= 60 && entry.label) {
    const labelEl = document.createElement('span');
    labelEl.className = 'task-bar-label';
    labelEl.textContent = entry.label;
    bar.appendChild(labelEl);
  }

  // Add hover events
  bar.addEventListener('mouseenter', showTooltip);
  bar.addEventListener('mousemove', moveTooltip);
  bar.addEventListener('mouseleave', hideTooltip);

  return bar;
}

/**
 * Create a full-span bar (no start, no end - spans entire visible range)
 */
function createFullSpanBar(entry, color, taskRow, rowCount) {
  const bar = document.createElement('div');
  bar.className = 'task-bar full-span';
  bar.dataset.label = entry.label || '';
  bar.dataset.sublabel = entry.sublabel || '';
  bar.dataset.comment = entry.comment || '';

  const cellWidth = 40;
  const left = 4;
  const width = TOTAL_COLUMNS * cellWidth - 8;

  bar.style.left = `${left}px`;
  bar.style.width = `${width}px`;
  bar.style.backgroundColor = color;
  bar.style.top = `${getVerticalPosition(taskRow, rowCount)}px`;
  bar.style.transform = 'none';

  if (entry.label) {
    const labelEl = document.createElement('span');
    labelEl.className = 'task-bar-label';
    labelEl.textContent = entry.label;
    bar.appendChild(labelEl);
  }

  bar.addEventListener('mouseenter', showTooltip);
  bar.addEventListener('mousemove', moveTooltip);
  bar.addEventListener('mouseleave', hideTooltip);

  return bar;
}

/**
 * Create a bar that starts at a point and spans to the end
 */
function createStartOnlyBar(entry, color, taskRow, rowCount) {
  const startParsed = parseTimeCode(entry.start);
  const startIndex = getAcademicIndex(startParsed);

  const bar = document.createElement('div');
  bar.className = 'task-bar';
  bar.dataset.label = entry.label || '';
  bar.dataset.sublabel = entry.sublabel || '';
  bar.dataset.comment = entry.comment || '';

  const cellWidth = 40;
  const left = startIndex * cellWidth + 4;
  const width = (TOTAL_COLUMNS - startIndex) * cellWidth - 8;

  bar.style.left = `${left}px`;
  bar.style.width = `${width}px`;
  bar.style.backgroundColor = color;
  bar.style.top = `${getVerticalPosition(taskRow, rowCount)}px`;
  bar.style.transform = 'none';

  if (width >= 60 && entry.label) {
    const labelEl = document.createElement('span');
    labelEl.className = 'task-bar-label';
    labelEl.textContent = entry.label;
    bar.appendChild(labelEl);
  }

  bar.addEventListener('mouseenter', showTooltip);
  bar.addEventListener('mousemove', moveTooltip);
  bar.addEventListener('mouseleave', hideTooltip);

  return bar;
}

/**
 * Create a deadline marker element
 */
function createDeadlineMarker(entry, color, taskRow, rowCount) {
  const endParsed = parseTimeCode(entry.end);
  const endIndex = getAcademicIndex(endParsed);

  const marker = document.createElement('div');
  marker.className = 'deadline-marker';
  marker.dataset.label = entry.label || '';
  marker.dataset.sublabel = entry.sublabel || '';
  marker.dataset.comment = entry.comment || '';

  // Calculate position (center of the cell)
  const cellWidth = 40;
  const left = endIndex * cellWidth + cellWidth / 2;
  const rowHeight = 50;
  const topPosition = (taskRow - 1) * rowHeight + rowHeight / 2;

  marker.style.left = `${left}px`;
  marker.style.top = `${topPosition}px`;
  marker.style.backgroundColor = color;
  marker.style.transform = 'translate(-50%, -50%) rotate(45deg)';

  // Add hover events
  marker.addEventListener('mouseenter', showTooltip);
  marker.addEventListener('mousemove', moveTooltip);
  marker.addEventListener('mouseleave', hideTooltip);

  return marker;
}

/**
 * Show tooltip
 */
function showTooltip(e) {
  const target = e.currentTarget;
  const label = target.dataset.label || '';
  const sublabel = target.dataset.sublabel || '';
  const comment = target.dataset.comment || '';

  elements.tooltipLabel.textContent = label || 'Untitled';
  elements.tooltipSublabel.textContent = sublabel;
  elements.tooltipComment.textContent = comment;

  elements.tooltip.classList.add('visible');
  moveTooltip(e);
}

/**
 * Move tooltip with cursor
 */
function moveTooltip(e) {
  const tooltip = elements.tooltip;
  const offset = 12;
  let x = e.clientX + offset;
  let y = e.clientY + offset;

  // Prevent tooltip from going off-screen
  const rect = tooltip.getBoundingClientRect();
  if (x + rect.width > window.innerWidth) {
    x = e.clientX - rect.width - offset;
  }
  if (y + rect.height > window.innerHeight) {
    y = e.clientY - rect.height - offset;
  }

  tooltip.style.left = `${x}px`;
  tooltip.style.top = `${y}px`;
}

/**
 * Hide tooltip
 */
function hideTooltip() {
  elements.tooltip.classList.remove('visible');
}

/**
 * Create a checkbox option for filter menu
 */
function createFilterOption(value, checked, onChange) {
  const option = document.createElement('label');
  option.className = 'filter-option' + (checked ? '' : ' unchecked');

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = checked;
  checkbox.value = value;
  checkbox.addEventListener('change', (e) => {
    option.classList.toggle('unchecked', !e.target.checked);
    onChange(value, e.target.checked);
  });

  const label = document.createElement('span');
  label.className = 'filter-option-label';
  label.textContent = value;

  option.appendChild(checkbox);
  option.appendChild(label);

  return option;
}

/**
 * Populate filter dropdowns with checkboxes
 */
function populateFilters() {
  const labels = getUniqueValues(scheduleData.entries, 'label');
  const sublabels = getUniqueValues(scheduleData.entries, 'sublabel');

  // Initialize all as checked
  checkedLabels = new Set(labels);
  checkedSublabels = new Set(sublabels);

  // Read from URL params (unchecked items)
  const params = new URLSearchParams(window.location.search);
  if (params.has('hideLabels')) {
    const hidden = params.get('hideLabels').split(',');
    hidden.forEach(h => checkedLabels.delete(h));
  }
  if (params.has('hideSublabels')) {
    const hidden = params.get('hideSublabels').split(',');
    hidden.forEach(h => checkedSublabels.delete(h));
  }

  // Populate label filter
  elements.labelOptions.innerHTML = '';
  labels.forEach(label => {
    const option = createFilterOption(
      label,
      checkedLabels.has(label),
      (value, checked) => {
        if (checked) {
          checkedLabels.add(value);
        } else {
          checkedLabels.delete(value);
        }
        applyFilters();
        updateToggleState();
      }
    );
    elements.labelOptions.appendChild(option);
  });

  // Populate sublabel filter
  elements.sublabelOptions.innerHTML = '';
  sublabels.forEach(sublabel => {
    const option = createFilterOption(
      sublabel,
      checkedSublabels.has(sublabel),
      (value, checked) => {
        if (checked) {
          checkedSublabels.add(value);
        } else {
          checkedSublabels.delete(value);
        }
        applyFilters();
        updateToggleState();
      }
    );
    elements.sublabelOptions.appendChild(option);
  });

  updateToggleState();
}

/**
 * Update toggle button state to show if filters are active
 */
function updateToggleState() {
  const allLabels = getUniqueValues(scheduleData.entries, 'label');
  const allSublabels = getUniqueValues(scheduleData.entries, 'sublabel');

  const hasUncheckedLabels = checkedLabels.size < allLabels.length;
  const hasUncheckedSublabels = checkedSublabels.size < allSublabels.length;

  elements.labelToggle.classList.toggle('has-unchecked', hasUncheckedLabels);
  elements.sublabelToggle.classList.toggle('has-unchecked', hasUncheckedSublabels);
}

/**
 * Toggle filter menu open/closed
 */
function toggleFilterMenu(toggle, menu) {
  const isOpen = menu.classList.contains('open');

  // Close all menus first
  document.querySelectorAll('.filter-menu').forEach(m => m.classList.remove('open'));
  document.querySelectorAll('.filter-toggle').forEach(t => t.classList.remove('active'));

  // Open this one if it was closed
  if (!isOpen) {
    menu.classList.add('open');
    toggle.classList.add('active');
  }
}

/**
 * Apply filters and re-render the chart
 */
function applyFilters() {
  const allLabels = getUniqueValues(scheduleData.entries, 'label');
  const allSublabels = getUniqueValues(scheduleData.entries, 'sublabel');

  // Update URL with hidden items
  const params = new URLSearchParams();
  const hiddenLabels = allLabels.filter(l => !checkedLabels.has(l));
  const hiddenSublabels = allSublabels.filter(s => !checkedSublabels.has(s));

  if (hiddenLabels.length > 0) {
    params.set('hideLabels', hiddenLabels.join(','));
  }
  if (hiddenSublabels.length > 0) {
    params.set('hideSublabels', hiddenSublabels.join(','));
  }

  // Preserve json param
  if (currentJsonFile !== 'schedule.json') {
    params.set('json', currentJsonFile.replace('.json', ''));
  }

  const newUrl = params.toString()
    ? `${window.location.pathname}?${params.toString()}`
    : window.location.pathname;
  window.history.replaceState({}, '', newUrl);

  // Get filtered data and re-render
  filteredData = getFilteredData();
  renderActivitySidebar();
  renderChartBody();
}

/**
 * Reset all filters (check all)
 */
function clearFilters() {
  const labels = getUniqueValues(scheduleData.entries, 'label');
  const sublabels = getUniqueValues(scheduleData.entries, 'sublabel');

  checkedLabels = new Set(labels);
  checkedSublabels = new Set(sublabels);

  // Update checkboxes
  elements.labelOptions.querySelectorAll('input[type="checkbox"]').forEach(cb => {
    cb.checked = true;
    cb.closest('.filter-option').classList.remove('unchecked');
  });
  elements.sublabelOptions.querySelectorAll('input[type="checkbox"]').forEach(cb => {
    cb.checked = true;
    cb.closest('.filter-option').classList.remove('unchecked');
  });

  applyFilters();
  updateToggleState();
}

/**
 * Sync scroll between sidebar and chart body
 */
function setupScrollSync() {
  elements.chartBody.addEventListener('scroll', () => {
    elements.activityList.scrollTop = elements.chartBody.scrollTop;
  });

  elements.activityList.addEventListener('scroll', () => {
    elements.chartBody.scrollTop = elements.activityList.scrollTop;
  });
}

/**
 * Setup filter dropdown behavior
 */
function setupFilterDropdowns() {
  // Toggle label menu
  elements.labelToggle.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleFilterMenu(elements.labelToggle, elements.labelMenu);
  });

  // Toggle sublabel menu
  elements.sublabelToggle.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleFilterMenu(elements.sublabelToggle, elements.sublabelMenu);
  });

  // Close menus when clicking outside
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.filter-dropdown')) {
      document.querySelectorAll('.filter-menu').forEach(m => m.classList.remove('open'));
      document.querySelectorAll('.filter-toggle').forEach(t => t.classList.remove('active'));
    }
  });

  // Prevent menu from closing when clicking inside
  elements.labelMenu.addEventListener('click', (e) => e.stopPropagation());
  elements.sublabelMenu.addEventListener('click', (e) => e.stopPropagation());
}

/**
 * Setup JSON file switcher
 */
function setupJsonSwitcher() {
  elements.jsonSwitcher.addEventListener('change', async (e) => {
    const selectedValue = e.target.value;
    currentJsonFile = selectedValue + '.json';

    // Update URL
    const params = new URLSearchParams(window.location.search);
    if (selectedValue !== 'schedule') {
      params.set('json', selectedValue);
    } else {
      params.delete('json');
    }
    // Clear filter params when switching
    params.delete('hideLabels');
    params.delete('hideSublabels');

    const newUrl = params.toString()
      ? `${window.location.pathname}?${params.toString()}`
      : window.location.pathname;
    window.history.replaceState({}, '', newUrl);

    // Load new data
    await loadScheduleData(currentJsonFile);
  });
}

/**
 * Load schedule data from JSON file
 */
async function loadScheduleData(jsonFile) {
  try {
    const response = await fetch(jsonFile);
    if (!response.ok) throw new Error(`Failed to load ${jsonFile}`);
    scheduleData = await response.json();

    // Build activity map
    buildActivityMap(scheduleData.activities);

    // Populate filters (resets filter state)
    populateFilters();

    // Get filtered data
    filteredData = getFilteredData();

    // Render components
    renderTimelineHeader();
    renderActivitySidebar();
    renderChartBody();

    // Apply initial filters from URL
    applyFilters();
  } catch (error) {
    console.error('Error loading schedule data:', error);
    document.body.innerHTML = `
      <div style="padding: 40px; text-align: center; color: #ef4444;">
        <h2>Error Loading Schedule</h2>
        <p>${error.message}</p>
        <p>Make sure ${jsonFile} exists and is valid JSON.</p>
      </div>
    `;
  }
}

/**
 * Initialize the application
 */
async function init() {
  try {
    // Check URL params for json file
    const params = new URLSearchParams(window.location.search);
    if (params.has('json')) {
      const jsonParam = params.get('json');
      currentJsonFile = jsonParam + '.json';
      elements.jsonSwitcher.value = jsonParam;
    }

    // Setup event listeners
    setupFilterDropdowns();
    setupJsonSwitcher();
    elements.clearFilters.addEventListener('click', clearFilters);
    setupScrollSync();

    // Load schedule data
    await loadScheduleData(currentJsonFile);

  } catch (error) {
    console.error('Error initializing application:', error);
    document.body.innerHTML = `
      <div style="padding: 40px; text-align: center; color: #ef4444;">
        <h2>Error Loading Schedule</h2>
        <p>${error.message}</p>
        <p>Make sure schedule.json exists and is valid JSON.</p>
      </div>
    `;
  }
}

// Start the application
document.addEventListener('DOMContentLoaded', init);
