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
  yearCell.textContent = 'Academic Year (Aug - Jul)';
  elements.yearRow.appendChild(yearCell);

  // Render month cells in academic year order (Aug-Jul)
  // Each month spans 2 columns (for the two halves)
  ACADEMIC_MONTH_NAMES.forEach((month, index) => {
    const monthCell = document.createElement('div');
    monthCell.className = 'month-cell';
    monthCell.style.gridColumn = `span 2`;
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
 * Calculate cell width based on available timeline width
 */
function getCellWidth() {
  const chartRow = document.querySelector('.chart-row');
  if (!chartRow) return 40; // fallback

  // Get the actual computed width of the first grid cell
  const gridCell = chartRow.querySelector('.grid-cell');
  if (gridCell) {
    return gridCell.offsetWidth;
  }

  // Fallback: calculate from container width
  const timelineElement = document.getElementById('timeline');
  if (!timelineElement) return 40;
  const timelineWidth = timelineElement.offsetWidth;
  return Math.max(40, timelineWidth / TOTAL_COLUMNS);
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
  bar.dataset.startIndex = startIndex;
  bar.dataset.endIndex = endIndex;
  bar.dataset.taskRow = taskRow;
  bar.dataset.rowCount = rowCount;

  // Calculate position and width
  const cellWidth = getCellWidth();
  const left = startIndex * cellWidth + 4;
  const width = (endIndex - startIndex + 1) * cellWidth - 8;

  bar.style.left = `${left}px`;
  bar.style.width = `${width}px`;
  bar.style.backgroundColor = color;
  bar.style.top = `${getVerticalPosition(taskRow, rowCount)}px`;

  // Add label text inside bar if wide enough
  if (entry.label) {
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
  bar.dataset.startIndex = 0;
  bar.dataset.endIndex = TOTAL_COLUMNS - 1;
  bar.dataset.taskRow = taskRow;
  bar.dataset.rowCount = rowCount;

  const cellWidth = getCellWidth();
  const left = 4;
  const width = TOTAL_COLUMNS * cellWidth - 8;

  bar.style.left = `${left}px`;
  bar.style.width = `${width}px`;
  bar.style.backgroundColor = color;
  bar.style.top = `${getVerticalPosition(taskRow, rowCount)}px`;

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
  bar.dataset.startIndex = startIndex;
  bar.dataset.endIndex = TOTAL_COLUMNS - 1;
  bar.dataset.taskRow = taskRow;
  bar.dataset.rowCount = rowCount;

  const cellWidth = getCellWidth();
  const left = startIndex * cellWidth + 4;
  const width = (TOTAL_COLUMNS - startIndex) * cellWidth - 8;

  bar.style.left = `${left}px`;
  bar.style.width = `${width}px`;
  bar.style.backgroundColor = color;
  bar.style.top = `${getVerticalPosition(taskRow, rowCount)}px`;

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
  marker.dataset.endIndex = endIndex;
  marker.dataset.taskRow = taskRow;
  marker.dataset.rowCount = rowCount;

  // Calculate position (center of the cell)
  const cellWidth = getCellWidth();
  const left = endIndex * cellWidth + cellWidth / 2;

  marker.style.left = `${left}px`;
  marker.style.top = `${getVerticalPosition(taskRow, rowCount)}px`;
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
  highlightCurrentTimeColumn();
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
 * Reposition all task bars when window resizes
 */
function repositionBars() {
  const chartRows = document.querySelectorAll('.chart-row:not(.hidden)');
  const cellWidth = getCellWidth();

  chartRows.forEach(row => {
    const taskBars = row.querySelectorAll('.task-bar');
    const markers = row.querySelectorAll('.deadline-marker');

    taskBars.forEach(bar => {
      // Get the stored positioning data from data attributes
      const startIndexStr = bar.dataset.startIndex;
      const endIndexStr = bar.dataset.endIndex;
      const taskRowStr = bar.dataset.taskRow;
      const rowCountStr = bar.dataset.rowCount;

      if (startIndexStr !== undefined && endIndexStr !== undefined) {
        const startIndex = parseInt(startIndexStr);
        const endIndex = parseInt(endIndexStr);
        const taskRow = parseInt(taskRowStr);
        const rowCount = parseInt(rowCountStr);

        // Recalculate position and width
        const left = startIndex * cellWidth + 4;
        const width = (endIndex - startIndex + 1) * cellWidth - 8;

        bar.style.left = `${left}px`;
        bar.style.width = `${width}px`;
        bar.style.top = `${getVerticalPosition(taskRow, rowCount)}px`;
      }
    });

    markers.forEach(marker => {
      const endIndexStr = marker.dataset.endIndex;
      const taskRowStr = marker.dataset.taskRow;
      const rowCountStr = marker.dataset.rowCount;

      if (endIndexStr !== undefined) {
        const endIndex = parseInt(endIndexStr);
        const taskRow = parseInt(taskRowStr);
        const rowCount = parseInt(rowCountStr);

        // Recalculate marker position
        const left = endIndex * cellWidth + cellWidth / 2;

        marker.style.left = `${left}px`;
        marker.style.top = `${getVerticalPosition(taskRow, rowCount)}px`;
      }
    });
  });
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
 * Setup resize listener to reposition bars
 */
function setupResizeListener() {
  let resizeTimeout;

  window.addEventListener('resize', () => {
    clearTimeout(resizeTimeout);
    resizeTimeout = setTimeout(() => {
      repositionBars();
    }, 150); // Debounce resize events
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
 * Export the chart to SVG
 */
function exportToSVG() {
  try {
    // Get the timeline element (containing header and chart)
    const timelineElement = document.getElementById('timeline');
    const sidebarElement = document.querySelector('.sidebar');
    const chartBody = document.getElementById('chart-body');
    const timelineHeader = document.getElementById('timeline-header');

    // Calculate dimensions
    const sidebarWidth = parseInt(window.getComputedStyle(sidebarElement).width);
    const headerHeight = parseInt(window.getComputedStyle(timelineHeader).height);
    const contentHeight = chartBody.offsetHeight + headerHeight;

    // Calculate timeline width based on actual cell dimensions
    const cellWidth = getCellWidth();
    const monthCells = document.querySelectorAll('.month-row .month-cell');
    const numColumns = monthCells.length * 2; // Each month cell represents 2 columns
    const timelineWidth = cellWidth * numColumns;

    const svgWidth = sidebarWidth + timelineWidth;
    const svgHeight = contentHeight;

    // Create SVG element
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', svgWidth);
    svg.setAttribute('height', svgHeight);
    svg.setAttribute('viewBox', `0 0 ${svgWidth} ${svgHeight}`);
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

    // Add white background
    const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    bg.setAttribute('width', svgWidth);
    bg.setAttribute('height', svgHeight);
    bg.setAttribute('fill', '#ffffff');
    svg.appendChild(bg);

    // Create a group for the entire content
    const mainGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    mainGroup.setAttribute('id', 'chart-content');
    svg.appendChild(mainGroup);

    // Render sidebar
    renderSidebarToSVG(mainGroup, sidebarElement, sidebarWidth, contentHeight);

    // Render header and chart
    renderTimelineToSVG(mainGroup, timelineElement, sidebarWidth, timelineWidth, contentHeight);

    // Convert SVG to string and download
    const svgString = new XMLSerializer().serializeToString(svg);
    const blob = new Blob([svgString], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `schedule-${new Date().toISOString().split('T')[0]}.svg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  } catch (error) {
    console.error('Error exporting to SVG:', error);
    alert('Error exporting to SVG: ' + error.message);
  }
}

/**
 * Render sidebar content to SVG
 */
function renderSidebarToSVG(parentGroup, sidebarElement, sidebarWidth, contentHeight) {
  // Background
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  bg.setAttribute('x', '0');
  bg.setAttribute('y', '0');
  bg.setAttribute('width', sidebarWidth);
  bg.setAttribute('height', contentHeight);
  bg.setAttribute('fill', '#1e293b');
  parentGroup.appendChild(bg);

  // Get activity rows from the DOM
  const activityRows = document.querySelectorAll('.activity-row:not(.hidden)');
  const headerHeight = document.getElementById('timeline-header').offsetHeight;

  // Render header
  const headerY = 0;
  const headerGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  headerGroup.setAttribute('id', 'sidebar-header');

  // Header background
  const headerBg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  headerBg.setAttribute('x', '0');
  headerBg.setAttribute('y', headerY);
  headerBg.setAttribute('width', sidebarWidth);
  headerBg.setAttribute('height', headerHeight);
  headerBg.setAttribute('fill', '#1e293b');
  headerGroup.appendChild(headerBg);

  // Header text
  const headerText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  headerText.setAttribute('x', sidebarWidth / 2);
  headerText.setAttribute('y', headerHeight - 12);
  headerText.setAttribute('text-anchor', 'middle');
  headerText.setAttribute('font-size', '12px');
  headerText.setAttribute('font-weight', '600');
  headerText.setAttribute('fill', '#94a3b8');
  headerText.setAttribute('text-transform', 'uppercase');
  headerText.textContent = 'Activity';
  headerGroup.appendChild(headerText);

  // Border
  const headerBorder = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  headerBorder.setAttribute('x1', '0');
  headerBorder.setAttribute('y1', headerHeight);
  headerBorder.setAttribute('x2', sidebarWidth);
  headerBorder.setAttribute('y2', headerHeight);
  headerBorder.setAttribute('stroke', '#475569');
  headerBorder.setAttribute('stroke-width', '1');
  headerGroup.appendChild(headerBorder);

  parentGroup.appendChild(headerGroup);

  // Render activity rows
  let currentY = headerHeight;
  activityRows.forEach(row => {
    const rowHeight = row.offsetHeight;
    const activity = row.dataset.activity;
    const color = document.querySelector(`.activity-color`);
    const activityColor = color ? color.style.backgroundColor : '#6366f1';

    // Row background
    const rowBg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    rowBg.setAttribute('x', '0');
    rowBg.setAttribute('y', currentY);
    rowBg.setAttribute('width', sidebarWidth);
    rowBg.setAttribute('height', rowHeight);
    rowBg.setAttribute('fill', currentY % 100 === 0 ? '#2a3f5f' : '#1e293b');
    parentGroup.appendChild(rowBg);

    // Activity name with color dot
    const nameGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');

    // Color dot
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    dot.setAttribute('x', '12');
    dot.setAttribute('y', currentY + (rowHeight - 12) / 2);
    dot.setAttribute('width', '12');
    dot.setAttribute('height', '12');
    dot.setAttribute('fill', activityMap.get(activity) || '#6366f1');
    dot.setAttribute('rx', '3');
    nameGroup.appendChild(dot);

    // Activity name text
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', '32');
    text.setAttribute('y', currentY + (rowHeight / 2) + 4);
    text.setAttribute('font-size', '12px');
    text.setAttribute('font-weight', '500');
    text.setAttribute('fill', '#f8fafc');
    text.setAttribute('text-anchor', 'start');
    text.textContent = activity;
    nameGroup.appendChild(text);

    parentGroup.appendChild(nameGroup);

    // Border
    const border = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    border.setAttribute('x1', '0');
    border.setAttribute('y1', currentY + rowHeight);
    border.setAttribute('x2', sidebarWidth);
    border.setAttribute('y2', currentY + rowHeight);
    border.setAttribute('stroke', '#475569');
    border.setAttribute('stroke-width', '1');
    parentGroup.appendChild(border);

    currentY += rowHeight;
  });
}

/**
 * Render timeline (header + chart) to SVG
 */
function renderTimelineToSVG(parentGroup, timelineElement, offsetX, timelineWidth, contentHeight) {
  // Background
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  bg.setAttribute('x', offsetX);
  bg.setAttribute('y', '0');
  bg.setAttribute('width', timelineWidth);
  bg.setAttribute('height', contentHeight);
  bg.setAttribute('fill', '#f8fafc');
  parentGroup.appendChild(bg);

  // Render header
  const timelineHeader = document.getElementById('timeline-header');
  renderHeaderToSVG(parentGroup, timelineHeader, offsetX, timelineWidth);

  // Render chart body with bars
  const chartBody = document.getElementById('chart-body');
  const headerHeight = timelineHeader.offsetHeight;
  renderChartBodyToSVG(parentGroup, chartBody, offsetX, headerHeight, timelineWidth);
}

/**
 * Render header (year and month rows) to SVG
 */
function renderHeaderToSVG(parentGroup, headerElement, offsetX, timelineWidth) {
  const headerHeight = headerElement.offsetHeight;
  const monthCells = document.querySelectorAll('.month-row .month-cell');
  // Use the actual computed cell width from the DOM
  const domCellWidth = getCellWidth();
  const cellWidth = domCellWidth;

  // Year row
  const yearRow = document.querySelector('.year-row');
  const yearRowHeight = 50;

  // Year row background
  const yearBg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  yearBg.setAttribute('x', offsetX);
  yearBg.setAttribute('y', '0');
  yearBg.setAttribute('width', timelineWidth);
  yearBg.setAttribute('height', yearRowHeight);
  yearBg.setAttribute('fill', '#f1f5f9');
  parentGroup.appendChild(yearBg);

  // Year text
  const yearText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  yearText.setAttribute('x', offsetX + timelineWidth / 2);
  yearText.setAttribute('y', yearRowHeight - 15);
  yearText.setAttribute('text-anchor', 'middle');
  yearText.setAttribute('font-size', '14px');
  yearText.setAttribute('font-weight', '700');
  yearText.setAttribute('fill', '#1e293b');
  yearText.textContent = 'Academic Year (Aug - Jul)';
  parentGroup.appendChild(yearText);

  // Render month row
  let currentX = offsetX;
  monthCells.forEach((monthCell, index) => {
    const monthText = monthCell.textContent;
    const columnWidth = cellWidth * 2; // Each month spans 2 columns

    // Month background
    const monthBg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    monthBg.setAttribute('x', currentX);
    monthBg.setAttribute('y', yearRowHeight);
    monthBg.setAttribute('width', columnWidth);
    monthBg.setAttribute('height', 50);
    monthBg.setAttribute('fill', '#f8fafc');
    parentGroup.appendChild(monthBg);

    // Month text
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', currentX + columnWidth / 2);
    text.setAttribute('y', yearRowHeight + 35);
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('font-size', '11px');
    text.setAttribute('font-weight', '600');
    text.setAttribute('fill', '#64748b');
    text.setAttribute('text-transform', 'uppercase');
    text.textContent = monthText;
    parentGroup.appendChild(text);

    // Border
    const border = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    border.setAttribute('x1', currentX + columnWidth);
    border.setAttribute('y1', yearRowHeight);
    border.setAttribute('x2', currentX + columnWidth);
    border.setAttribute('y2', yearRowHeight + 50);
    border.setAttribute('stroke', '#e2e8f0');
    border.setAttribute('stroke-width', '1');
    parentGroup.appendChild(border);

    currentX += columnWidth;
  });

  // Bottom border of header
  const bottomBorder = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  bottomBorder.setAttribute('x1', offsetX);
  bottomBorder.setAttribute('y1', headerHeight);
  bottomBorder.setAttribute('x2', offsetX + timelineWidth);
  bottomBorder.setAttribute('y2', headerHeight);
  bottomBorder.setAttribute('stroke', '#e2e8f0');
  bottomBorder.setAttribute('stroke-width', '2');
  parentGroup.appendChild(bottomBorder);
}

/**
 * Render chart body with bars to SVG
 */
function renderChartBodyToSVG(parentGroup, chartBodyElement, offsetX, startY, timelineWidth) {
  const chartRows = chartBodyElement.querySelectorAll('.chart-row:not(.hidden)');
  // Use the actual computed cell width from the DOM
  const cellWidth = getCellWidth();

  let currentY = startY;

  chartRows.forEach((row, rowIndex) => {
    const rowHeight = row.offsetHeight;

    // Row background (alternating)
    const rowBg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    rowBg.setAttribute('x', offsetX);
    rowBg.setAttribute('y', currentY);
    rowBg.setAttribute('width', timelineWidth);
    rowBg.setAttribute('height', rowHeight);
    rowBg.setAttribute('fill', rowIndex % 2 === 1 ? '#f1f5f9' : '#f8fafc');
    parentGroup.appendChild(rowBg);

    // Render grid cells
    const gridCells = row.querySelectorAll('.grid-cell');
    gridCells.forEach((cell, cellIndex) => {
      const cellX = offsetX + cellIndex * cellWidth;

      // Grid line
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', cellX + cellWidth);
      line.setAttribute('y1', currentY);
      line.setAttribute('x2', cellX + cellWidth);
      line.setAttribute('y2', currentY + rowHeight);
      line.setAttribute('stroke', '#e2e8f0');
      line.setAttribute('stroke-width', '1');
      parentGroup.appendChild(line);
    });

    // Render task bars
    const taskBars = row.querySelectorAll('.task-bar');
    taskBars.forEach(taskBar => {
      const leftStyle = taskBar.style.left;
      const widthStyle = taskBar.style.width;
      const topStyle = taskBar.style.top;

      if (leftStyle && widthStyle && topStyle) {
        // Use the actual rendered positions from the DOM
        const barX = offsetX + parseInt(leftStyle);
        const barWidth = parseInt(widthStyle);
        const barTopOffset = parseInt(topStyle) - currentY;
        const barColor = taskBar.style.backgroundColor;
        const barLabel = taskBar.textContent;

        // Bar rectangle
        const bar = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        bar.setAttribute('x', barX);
        bar.setAttribute('y', currentY + barTopOffset);
        bar.setAttribute('width', barWidth);
        bar.setAttribute('height', '28');
        bar.setAttribute('fill', barColor);
        bar.setAttribute('rx', '4');
        parentGroup.appendChild(bar);

        // Bar label
        if (barLabel) {
          const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
          text.setAttribute('x', barX + 8);
          text.setAttribute('y', currentY + barTopOffset + 18);
          text.setAttribute('font-size', '11px');
          text.setAttribute('font-weight', '600');
          text.setAttribute('fill', '#ffffff');
          text.setAttribute('text-shadow', '0 1px 2px rgba(0, 0, 0, 0.3)');
          text.textContent = barLabel;
          parentGroup.appendChild(text);
        }
      }
    });

    // Render deadline markers
    const markers = row.querySelectorAll('.deadline-marker');
    markers.forEach(marker => {
      const leftStyle = marker.style.left;
      const topStyle = marker.style.top;

      if (leftStyle && topStyle) {
        // Use the actual rendered position from the DOM
        const markerX = offsetX + parseInt(leftStyle);
        const markerTopOffset = parseInt(topStyle) - currentY;
        const markerColor = marker.style.backgroundColor;

        // Diamond marker (rotated square)
        const markerElement = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        markerElement.setAttribute('x', markerX - 7);
        markerElement.setAttribute('y', currentY + markerTopOffset - 7);
        markerElement.setAttribute('width', '14');
        markerElement.setAttribute('height', '14');
        markerElement.setAttribute('fill', markerColor);
        markerElement.setAttribute('rx', '2');
        markerElement.setAttribute('transform', `rotate(45 ${markerX} ${currentY + markerTopOffset})`);
        parentGroup.appendChild(markerElement);
      }
    });

    // Row border
    const border = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    border.setAttribute('x1', offsetX);
    border.setAttribute('y1', currentY + rowHeight);
    border.setAttribute('x2', offsetX + timelineWidth);
    border.setAttribute('y2', currentY + rowHeight);
    border.setAttribute('stroke', '#e2e8f0');
    border.setAttribute('stroke-width', '1');
    parentGroup.appendChild(border);

    currentY += rowHeight;
  });
}

/**
 * Get the current academic year column index based on today's date
 */
function getCurrentAcademicColumnIndex() {
  const today = new Date();
  const currentMonth = today.getMonth(); // 0 = Jan, 11 = Dec
  const currentDate = today.getDate();

  // Convert calendar month to academic year month
  // Academic year: Aug(0), Sep(1), Oct(2), Nov(3), Dec(4), Jan(5), Feb(6), Mar(7), Apr(8), May(9), Jun(10), Jul(11)
  // Calendar months: Jan(0), Feb(1), Mar(2), Apr(3), May(4), Jun(5), Jul(6), Aug(7), Sep(8), Oct(9), Nov(10), Dec(11)
  let academicMonth;

  if (currentMonth >= 7) { // Aug-Dec (months 7-11)
    academicMonth = currentMonth - 7; // 0-4 (Aug-Dec)
  } else { // Jan-Jul (months 0-6)
    academicMonth = currentMonth + 5; // 5-11 (Jan-Jul)
  }

  // Determine which half of the month (1 or 2)
  const half = currentDate <= 15 ? 1 : 2;

  // Calculate column index (0-23)
  const columnIndex = (academicMonth * 2) + (half - 1);

  return columnIndex;
}

/**
 * Highlight the current time column
 */
function highlightCurrentTimeColumn() {
  const columnIndex = getCurrentAcademicColumnIndex();

  // Remove any previous highlighting
  document.querySelectorAll('.grid-cell.current-time').forEach(cell => {
    cell.classList.remove('current-time');
  });

  // Add highlighting to all grid cells in the current column
  const allRows = document.querySelectorAll('.chart-row');
  allRows.forEach(row => {
    const gridCells = row.querySelectorAll('.grid-cell');
    if (gridCells[columnIndex]) {
      gridCells[columnIndex].classList.add('current-time');
    }
  });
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
    document.getElementById('export-svg').addEventListener('click', exportToSVG);
    setupScrollSync();
    setupResizeListener();

    // Load schedule data
    await loadScheduleData(currentJsonFile);

    // Highlight current time column
    highlightCurrentTimeColumn();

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
