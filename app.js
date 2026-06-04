const STORAGE_KEY = "rice-field-records-v1";
const DRAFT_STORAGE_KEY = "rice-field-record-drafts-v1";
const SUPABASE_URL = "https://tamqxznumrkzwyhxfqfm.supabase.co";
const SUPABASE_KEY = "sb_publishable_qGFjo7L2Lx-Z5_ZehGbhRQ_Qe_eTZ0b";
const SUPABASE_TABLE = "rice_app_state";
const CLOUD_STATE_ID = "main";

const stages = ["育秧期", "返青期", "分蘖期", "拔节期", "孕穗期", "抽穗期", "灌浆期", "成熟期"];

const typeLabels = {
  fertilizer: "施肥",
  pesticide: "打药",
  seedling: "育秧",
  transplanting: "插秧",
  harvest: "采收",
};

const fieldDataset = window.RICE_FIELD_DATA || {
  datasetVersion: "fallback-empty",
  baseName: "26年地块基地",
  fields: [],
};

let state = normalizeState(loadState());
let fieldMap;
let fullMapViewBox = "0 0 1200 780";
const mapLayers = new Map();
let cloudReady = false;
let cloudSaveTimer;
let applyingCloudState = false;

const els = {
  baseName: document.querySelector("#baseName"),
  projectVariety: document.querySelector("#projectVariety"),
  totalArea: document.querySelector("#totalArea"),
  fieldList: document.querySelector("#fieldList"),
  fieldFilter: document.querySelector("#fieldFilter"),
  filterSummary: document.querySelector("#filterSummary"),
  dashboardTitle: document.querySelector("#dashboardTitle"),
  fieldCount: document.querySelector("#fieldCount"),
  fertilizerCount: document.querySelector("#fertilizerCount"),
  pesticideCount: document.querySelector("#pesticideCount"),
  photoCount: document.querySelector("#photoCount"),
  stagePercent: document.querySelector("#stagePercent"),
  stageProgress: document.querySelector("#stageProgress"),
  stageSteps: document.querySelector("#stageSteps"),
  activityFieldPicker: document.querySelector("#activityFieldPicker"),
  growthFieldPicker: document.querySelector("#growthFieldPicker"),
  photoFieldPicker: document.querySelector("#photoFieldPicker"),
  growthStage: document.querySelector("#growthStage"),
  activityForm: document.querySelector("#activityForm"),
  activityType: document.querySelector("#activityType"),
  activityStartDate: document.querySelector("#activityStartDate"),
  activityEndDate: document.querySelector("#activityEndDate"),
  material: document.querySelector("#material"),
  dosage: document.querySelector("#dosage"),
  activityNote: document.querySelector("#activityNote"),
  activityList: document.querySelector("#activityList"),
  growthForm: document.querySelector("#growthForm"),
  growthStartDate: document.querySelector("#growthStartDate"),
  growthEndDate: document.querySelector("#growthEndDate"),
  plantHeight: document.querySelector("#plantHeight"),
  leafColor: document.querySelector("#leafColor"),
  growthNote: document.querySelector("#growthNote"),
  growthList: document.querySelector("#growthList"),
  photoForm: document.querySelector("#photoForm"),
  photoInput: document.querySelector("#photoInput"),
  photoNote: document.querySelector("#photoNote"),
  photoStartDate: document.querySelector("#photoStartDate"),
  photoEndDate: document.querySelector("#photoEndDate"),
  gallery: document.querySelector("#gallery"),
  fieldMap: document.querySelector("#fieldMap"),
  fitMapButton: document.querySelector("#fitMapButton"),
  exportButton: document.querySelector("#exportButton"),
  syncStatus: document.querySelector("#syncStatus"),
};

init();

function init() {
  setDefaultDates();
  hydrateBaseForm();
  renderStageOptions();
  hydrateDrafts();
  render();
  bindEvents();
  initMap();
  saveState();
  loadCloudState();
}

function loadState() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      return JSON.parse(saved);
    } catch {
      localStorage.removeItem(STORAGE_KEY);
    }
  }
  return null;
}

function normalizeState(saved) {
  const today = new Date().toISOString().slice(0, 10);

  if (!saved) {
    return {
      datasetVersion: fieldDataset.datasetVersion,
      base: { name: fieldDataset.baseName || "26年地块基地", variety: "" },
      activeFieldId: "all",
      fields: buildDatasetFields(today),
      activities: [],
      growth: [],
      photos: [],
    };
  }

  if (saved.fields && saved.base) {
    const shouldUseKmlDataset = saved.datasetVersion !== fieldDataset.datasetVersion;
    const fields = shouldUseKmlDataset
      ? buildDatasetFields(today)
      : saved.fields.map((field, index) => ({
        zone: field.zone || inferZone(index),
        ...field,
      }));
    const fallbackFieldId = fields[0]?.id;

    return {
      ...saved,
      datasetVersion: fieldDataset.datasetVersion,
      base: {
        ...saved.base,
        name: shouldUseKmlDataset ? fieldDataset.baseName || "26年地块基地" : saved.base.name,
        variety: saved.base.variety || "",
      },
      activeFieldId: shouldUseKmlDataset ? "all" : saved.activeFieldId || "all",
      fields,
      activities: shouldUseKmlDataset ? [] : (saved.activities || []).map((item) => withFieldIds(item, fallbackFieldId)),
      growth: shouldUseKmlDataset ? [] : (saved.growth || []).map((item) => withFieldIds(item, fallbackFieldId)),
      photos: shouldUseKmlDataset ? [] : (saved.photos || []).map((item) => withFieldIds(item, fallbackFieldId)),
    };
  }

  return {
    datasetVersion: fieldDataset.datasetVersion,
    base: { name: fieldDataset.baseName || "26年地块基地", variety: "" },
    activeFieldId: "all",
    fields: buildDatasetFields(today),
    activities: [],
    growth: [],
    photos: [],
  };
}

function buildDatasetFields(defaultDate) {
  return fieldDataset.fields.map((field, index) => ({
    id: field.id || `kml-field-${index + 1}`,
    zone: field.zone || inferZone(index),
    name: field.name || `地块${index + 1}`,
    variety: field.variety || "",
    transplantDate: field.transplantDate || defaultDate,
    coordinates: field.coordinates || [],
    polygons: field.polygons?.length ? field.polygons : [field.coordinates || []].filter((polygon) => polygon.length),
  }));
}

function withFieldIds(item, fallbackFieldId) {
  return {
    ...item,
    fieldIds: item.fieldIds?.length ? item.fieldIds : [item.fieldId || fallbackFieldId].filter(Boolean),
    startDate: item.startDate || item.date || "",
    endDate: item.endDate || "",
  };
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  if (cloudReady && !applyingCloudState) scheduleCloudSave();
}

async function loadCloudState() {
  updateSyncStatus("连接云端中", "pending");

  try {
    const rows = await supabaseRequest(`${SUPABASE_TABLE}?id=eq.${encodeURIComponent(CLOUD_STATE_ID)}&select=payload,updated_at`);
    cloudReady = true;

    if (rows?.[0]?.payload) {
      applyingCloudState = true;
      state = normalizeState(rows[0].payload);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      hydrateBaseForm();
      render();
      rebuildMap();
      applyingCloudState = false;
      updateSyncStatus(`已连接云端 ${formatDateTime(rows[0].updated_at)}`, "ok");
      return;
    }

    await saveCloudStateNow();
  } catch (error) {
    cloudReady = false;
    applyingCloudState = false;
    console.error(error);
    const message = String(error.message || error);
    updateSyncStatus(message.includes(SUPABASE_TABLE)
      ? "未找到云端表，请先运行 SQL"
      : "云端未连接，本地保存中", "error");
  }
}

function scheduleCloudSave() {
  clearTimeout(cloudSaveTimer);
  updateSyncStatus("同步中", "pending");
  cloudSaveTimer = setTimeout(() => {
    saveCloudStateNow().catch((error) => {
      console.error(error);
      updateSyncStatus("云端同步失败，本地已保存", "error");
    });
  }, 700);
}

async function saveCloudStateNow() {
  if (!cloudReady) return;

  const rows = await supabaseRequest(`${SUPABASE_TABLE}?on_conflict=id`, {
    method: "POST",
    headers: {
      Prefer: "resolution=merge-duplicates,return=representation",
    },
    body: JSON.stringify({
      id: CLOUD_STATE_ID,
      payload: state,
      updated_at: new Date().toISOString(),
    }),
  });
  updateSyncStatus(`已同步云端 ${formatDateTime(rows?.[0]?.updated_at)}`, "ok");
}

async function supabaseRequest(path, options = {}) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method: options.method || "GET",
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      "Content-Type": "application/json",
      ...options.headers,
    },
    body: options.body,
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(detail || `Supabase request failed: ${response.status}`);
  }

  if (response.status === 204) return null;
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

function updateSyncStatus(text, status = "pending") {
  if (!els.syncStatus) return;
  els.syncStatus.textContent = text;
  els.syncStatus.dataset.status = status;
}

function bindEvents() {
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => switchTab(tab.dataset.tab));
  });

  els.baseName.addEventListener("input", () => {
    state.base.name = els.baseName.value.trim() || "未命名基地";
    saveState();
    renderBase();
  });

  els.projectVariety.addEventListener("input", () => {
    state.base.variety = els.projectVariety.value.trim();
    saveState();
    renderFields();
  });

  els.fieldFilter.addEventListener("change", () => {
    state.activeFieldId = els.fieldFilter.value;
    saveState();
    render();
  });

  els.activityForm.addEventListener("submit", addActivity);
  els.growthForm.addEventListener("submit", addGrowth);
  els.photoForm.addEventListener("submit", addPhotos);
  els.fitMapButton.addEventListener("click", fitMapToFields);
  els.exportButton.addEventListener("click", exportRecords);
  bindDraftAutosave();
}

function hydrateBaseForm() {
  els.baseName.value = state.base.name;
  els.projectVariety.value = state.base.variety || "";
}

function hydrateDrafts() {
  const drafts = loadDrafts();
  getDraftControls().forEach((control) => {
    if (control.type === "file") return;
    if (drafts[control.id] !== undefined) {
      control.value = drafts[control.id];
    }
  });
}

function bindDraftAutosave() {
  getDraftControls().forEach((control) => {
    if (control.type === "file") return;
    control.addEventListener("input", saveDrafts);
    control.addEventListener("change", saveDrafts);
  });
}

function getDraftControls() {
  return [
    els.activityType,
    els.activityStartDate,
    els.activityEndDate,
    els.material,
    els.dosage,
    els.activityNote,
    els.growthStage,
    els.growthStartDate,
    els.growthEndDate,
    els.plantHeight,
    els.leafColor,
    els.growthNote,
    els.photoNote,
    els.photoStartDate,
    els.photoEndDate,
  ].filter(Boolean);
}

function loadDrafts() {
  try {
    return JSON.parse(localStorage.getItem(DRAFT_STORAGE_KEY) || "{}");
  } catch {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
    return {};
  }
}

function saveDrafts() {
  const drafts = {};
  getDraftControls().forEach((control) => {
    if (control.id && control.type !== "file") drafts[control.id] = control.value;
  });
  localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(drafts));
}

function setDefaultDates() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  const date = now.toISOString().slice(0, 10);
  els.activityStartDate.value = date;
  els.activityEndDate.value = date;
  els.growthStartDate.value = date;
  els.growthEndDate.value = date;
  els.photoStartDate.value = date;
  els.photoEndDate.value = date;
}

function renderStageOptions() {
  els.growthStage.innerHTML = stages.map((stage) => `<option>${stage}</option>`).join("");
}

function switchTab(tabName) {
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.classList.toggle("is-active", tab.dataset.tab === tabName);
  });

  document.querySelectorAll(".panel").forEach((panel) => {
    panel.classList.toggle("is-active", panel.id === `${tabName}Panel`);
  });

  if (tabName === "map" && fieldMap) {
    renderMapSelection();
  }
}

function removeField(id) {
  if (state.fields.length <= 1) return;
  state.fields = state.fields.filter((field) => field.id !== id);
  state.activities = state.activities
    .map((item) => ({ ...item, fieldIds: item.fieldIds.filter((fieldId) => fieldId !== id) }))
    .filter((item) => item.fieldIds.length);
  state.growth = state.growth
    .map((item) => ({ ...item, fieldIds: item.fieldIds.filter((fieldId) => fieldId !== id) }))
    .filter((item) => item.fieldIds.length);
  state.photos = state.photos
    .map((item) => ({ ...item, fieldIds: item.fieldIds.filter((fieldId) => fieldId !== id) }))
    .filter((item) => item.fieldIds.length);
  if (state.activeFieldId === id) state.activeFieldId = "all";
  saveState();
  render();
}

function addActivity(event) {
  event.preventDefault();
  const fieldIds = getSelectedFieldIds("activityFieldPicker");
  if (!fieldIds.length) return;

  state.activities.unshift({
    id: createId(),
    fieldIds,
    type: els.activityType.value,
    startDate: els.activityStartDate.value,
    endDate: els.activityEndDate.value,
    material: els.material.value.trim(),
    dosage: els.dosage.value.trim(),
    note: els.activityNote.value.trim(),
  });

  els.material.value = "";
  els.dosage.value = "";
  els.activityNote.value = "";
  saveState();
  saveDrafts();
  render();
}

function addGrowth(event) {
  event.preventDefault();
  const fieldIds = getSelectedFieldIds("growthFieldPicker");
  if (!fieldIds.length) return;

  state.growth.unshift({
    id: createId(),
    fieldIds,
    stage: els.growthStage.value,
    startDate: els.growthStartDate.value,
    endDate: els.growthEndDate.value,
    plantHeight: els.plantHeight.value,
    leafColor: els.leafColor.value,
    note: els.growthNote.value.trim(),
  });

  els.plantHeight.value = "";
  els.growthNote.value = "";
  saveState();
  saveDrafts();
  render();
}

async function addPhotos(event) {
  event.preventDefault();
  const files = Array.from(els.photoInput.files);
  const fieldIds = getSelectedFieldIds("photoFieldPicker");
  if (!files.length || !fieldIds.length) return;

  const encoded = await Promise.all(files.map(readFileAsDataUrl));
  encoded.forEach((src, index) => {
    state.photos.unshift({
      id: createId(),
      fieldIds,
      src,
      name: files[index].name,
      note: els.photoNote.value.trim(),
      startDate: els.photoStartDate.value,
      endDate: els.photoEndDate.value,
      date: new Date().toISOString(),
    });
  });

  els.photoInput.value = "";
  els.photoNote.value = "";
  saveState();
  saveDrafts();
  render();
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function deleteRecord(collection, id) {
  state[collection] = state[collection].filter((item) => item.id !== id);
  saveState();
  render();
}

function render() {
  renderBase();
  renderFields();
  renderFilter();
  renderPickers();
  renderStats();
  renderStages();
  renderActivities();
  renderGrowth();
  renderGallery();
  renderMapSelection();
}

function renderBase() {
  els.dashboardTitle.textContent = state.base.name || "未命名基地";
  els.totalArea.textContent = `${formatNumber(getTotalAreaMu())} 亩`;
}

function renderFields() {
  els.fieldList.innerHTML = groupFieldsByZone(state.fields).map(([zone, fields]) => `
    <section class="zone-group">
      <div class="zone-heading">
        <strong>${escapeHtml(zone)}</strong>
        <span>${fields.length} 个地块 · ${formatNumber(getFieldsAreaMu(fields))} 亩</span>
      </div>
      ${fields.map((field) => `
        <article class="field-item ${state.activeFieldId === field.id ? "is-active" : ""}">
          <button class="field-focus" type="button" data-focus-field="${field.id}">
            <strong>${escapeHtml(field.name)}</strong>
            <span>${escapeHtml(state.base.variety || field.variety || "未填品种")}</span>
            <em>面积 ${formatNumber(getFieldAreaMu(field))} 亩</em>
          </button>
          <button class="delete-button" type="button" title="删除田块" data-delete-field="${field.id}">×</button>
        </article>
      `).join("")}
    </section>
  `).join("");

  document.querySelectorAll("[data-focus-field]").forEach((button) => {
    button.addEventListener("click", () => {
      state.activeFieldId = button.dataset.focusField;
      saveState();
      render();
    });
  });

  document.querySelectorAll("[data-delete-field]").forEach((button) => {
    button.addEventListener("click", () => removeField(button.dataset.deleteField));
  });
}

function renderFilter() {
  const options = [
    `<option value="all">全部田块</option>`,
    ...groupFieldsByZone(state.fields).map(([zone, fields]) => `
      <optgroup label="${escapeHtml(zone)}">
        ${fields.map((field) => `<option value="${field.id}">${escapeHtml(field.name)}（${formatNumber(getFieldAreaMu(field))}亩）</option>`).join("")}
      </optgroup>
    `),
  ];
  els.fieldFilter.innerHTML = options.join("");
  els.fieldFilter.value = state.activeFieldId;

  const selectedFields = getActiveFields();
  els.filterSummary.textContent = state.activeFieldId === "all"
    ? `展示 ${selectedFields.length} 片田块`
    : `${selectedFields[0]?.name || "田块"} 单独展示`;
}

function renderPickers() {
  renderPicker(els.activityFieldPicker, "activity-fields");
  renderPicker(els.growthFieldPicker, "growth-fields");
  renderPicker(els.photoFieldPicker, "photo-fields");
}

function renderPicker(container, name) {
  const selectedIds = getActiveFields().map((field) => field.id);
  container.innerHTML = groupFieldsByZone(state.fields).map(([zone, fields]) => `
    <div class="picker-zone">
      <span>${escapeHtml(zone)}</span>
      ${fields.map((field) => {
        const checked = selectedIds.includes(field.id) ? "checked" : "";
        return `
          <label class="check-chip">
            <input type="checkbox" name="${name}" value="${field.id}" ${checked}>
            <span>${escapeHtml(field.name)} · ${formatNumber(getFieldAreaMu(field))}亩</span>
          </label>
        `;
      }).join("")}
    </div>
  `).join("");
}

function renderStats() {
  const activeIds = getActiveFieldIds();
  els.fieldCount.textContent = activeIds.length;
  els.fertilizerCount.textContent = state.activities
    .filter((item) => item.type === "fertilizer" && overlapsActiveFields(item, activeIds)).length;
  els.pesticideCount.textContent = state.activities
    .filter((item) => item.type === "pesticide" && overlapsActiveFields(item, activeIds)).length;
  els.photoCount.textContent = state.photos
    .filter((item) => overlapsActiveFields(item, activeIds)).length;
}

function renderStages() {
  const activeFields = getActiveFields();
  const stageByField = activeFields.map((field) => {
    const latest = state.growth.find((item) => item.fieldIds.includes(field.id));
    const index = latest ? Math.max(stages.indexOf(latest.stage), 0) : 0;
    return { field, latest, index };
  });
  const averageIndex = stageByField.length
    ? stageByField.reduce((sum, item) => sum + item.index, 0) / stageByField.length
    : 0;
  const percent = Math.round(((averageIndex + 1) / stages.length) * 100);

  els.stagePercent.textContent = `${percent}%`;
  els.stageProgress.style.width = `${percent}%`;

  if (state.activeFieldId === "all") {
    els.stageSteps.innerHTML = stageByField.map(({ field, latest, index }) => `
      <div class="stage-row">
        <span>${escapeHtml(field.name)}</span>
        <strong>${escapeHtml(field.zone || "未分片区")} · ${latest ? escapeHtml(stages[index]) : "未观察"}</strong>
      </div>
    `).join("");
    return;
  }

  const currentIndex = stageByField[0]?.index || 0;
  els.stageSteps.innerHTML = stages.map((stage, index) => {
    const statusClass = index < currentIndex ? "is-done" : index === currentIndex ? "is-current" : "";
    return `
      <div class="stage-step ${statusClass}">
        <span class="stage-dot" aria-hidden="true"></span>
        <span>${stage}</span>
      </div>
    `;
  }).join("");
}

function renderActivities() {
  const records = state.activities.filter((item) => overlapsActiveFields(item, getActiveFieldIds()));
  if (!records.length) {
    els.activityList.innerHTML = `<div class="empty">还没有农事记录，先添加一次施肥、打药、育秧、插秧或采收操作。</div>`;
    return;
  }

  els.activityList.innerHTML = records.map((item) => `
    <article class="record-card">
      <span class="type-pill ${item.type}">${typeLabels[item.type]}</span>
      <div>
        <h3>${escapeHtml(item.material || typeLabels[item.type])}</h3>
        <p>${formatRange(item.startDate, item.endDate)}${item.dosage ? ` · ${escapeHtml(item.dosage)}` : ""}</p>
        <div class="field-tags">${renderFieldTags(item.fieldIds)}</div>
        ${item.note ? `<p>${escapeHtml(item.note)}</p>` : ""}
      </div>
      <button class="delete-button" type="button" title="删除记录" data-delete="activities" data-id="${item.id}">×</button>
    </article>
  `).join("");

  bindDeleteButtons();
}

function renderGrowth() {
  const records = state.growth.filter((item) => overlapsActiveFields(item, getActiveFieldIds()));
  if (!records.length) {
    els.growthList.innerHTML = `<div class="empty">还没有生长观察，记录一次株高、叶色和生育阶段即可生成进度。</div>`;
    return;
  }

  els.growthList.innerHTML = records.map((item) => `
    <article class="record-card">
      <span class="type-pill">${escapeHtml(item.stage)}</span>
      <div>
        <h3>${formatRange(item.startDate, item.endDate)}</h3>
        <p>${item.plantHeight ? `株高 ${escapeHtml(item.plantHeight)} cm · ` : ""}叶色 ${escapeHtml(item.leafColor)}</p>
        <div class="field-tags">${renderFieldTags(item.fieldIds)}</div>
        ${item.note ? `<p>${escapeHtml(item.note)}</p>` : ""}
      </div>
      <button class="delete-button" type="button" title="删除观察" data-delete="growth" data-id="${item.id}">×</button>
    </article>
  `).join("");

  bindDeleteButtons();
}

function renderGallery() {
  const photos = state.photos.filter((photo) => overlapsActiveFields(photo, getActiveFieldIds()));
  if (!photos.length) {
    els.gallery.innerHTML = `<div class="empty">图片会保存在本浏览器中，可用于追踪病虫害、长势和田间水层。</div>`;
    return;
  }

  els.gallery.innerHTML = photos.map((photo) => `
    <figure class="photo-card">
      <img src="${photo.src}" alt="${escapeHtml(photo.note || photo.name)}">
      <figcaption>
        <strong>${escapeHtml(photo.note || "田间图片")}</strong><br>
        ${formatRange(photo.startDate, photo.endDate)}
        <div class="field-tags">${renderFieldTags(photo.fieldIds)}</div>
        <button class="delete-button" type="button" title="删除图片" data-delete="photos" data-id="${photo.id}">×</button>
      </figcaption>
    </figure>
  `).join("");

  bindDeleteButtons();
}

function initMap() {
  if (!els.fieldMap || fieldMap) return;

  const bounds = getCoordinateBounds(state.fields);
  if (!bounds) {
    els.fieldMap.innerHTML = `<div class="empty">KML 中没有可绘制的地块边界。</div>`;
    return;
  }

  const width = 1200;
  const height = 780;
  const padding = 28;
  const project = createProjector(bounds, width, height, padding);

  fieldMap = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  fullMapViewBox = `0 0 ${width} ${height}`;
  fieldMap.setAttribute("viewBox", fullMapViewBox);
  fieldMap.setAttribute("role", "img");
  fieldMap.setAttribute("aria-label", "26年地块 KML 边界图");
  fieldMap.classList.add("field-map-svg");

  const background = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  background.setAttribute("width", width);
  background.setAttribute("height", height);
  background.setAttribute("class", "map-background");
  fieldMap.appendChild(background);

  mapLayers.clear();

  state.fields.forEach((field) => {
    const polygons = getFieldPolygons(field);
    if (!polygons.length) return;
    const areaText = `${formatNumber(getFieldAreaMu(field))}亩`;
    const elements = [];

    polygons.forEach((coordinates, index) => {
      const polygon = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
      polygon.setAttribute("points", coordinates.map(([lat, lng]) => project(lat, lng).join(",")).join(" "));
      polygon.dataset.fieldId = field.id;
      polygon.setAttribute("tabindex", "0");
      polygon.setAttribute("aria-label", `${field.zone} / ${field.name}`);

      const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
      title.textContent = `${field.zone} / ${field.name} / ${areaText}`;
      polygon.appendChild(title);

      polygon.addEventListener("click", () => {
        state.activeFieldId = field.id;
        saveState();
        render();
        switchTab("map");
      });
      polygon.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          polygon.dispatchEvent(new MouseEvent("click"));
        }
      });

      fieldMap.appendChild(polygon);
      elements.push(polygon);
      mapLayers.set(`${field.id}:polygon:${index}`, polygon);
    });

    mapLayers.set(field.id, elements);

    const labelPoint = getPolygonLabelPoint(getLargestPolygon(polygons), project);
    if (labelPoint) {
      const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
      label.setAttribute("x", labelPoint.x);
      label.setAttribute("y", labelPoint.y);
      label.setAttribute("class", "map-area-label");
      label.dataset.fieldId = field.id;
      label.textContent = areaText;
      fieldMap.appendChild(label);
      mapLayers.set(`${field.id}:label`, label);
    }
  });

  els.fieldMap.innerHTML = "";
  els.fieldMap.appendChild(fieldMap);
  renderMapSelection();
}

function rebuildMap() {
  if (!els.fieldMap) return;
  fieldMap = null;
  mapLayers.clear();
  els.fieldMap.innerHTML = "";
  initMap();
}

function renderMapSelection() {
  if (!fieldMap) return;

  mapLayers.forEach((entry, key) => {
    if (Array.isArray(entry)) return;
    const fieldId = key.split(":")[0];
    entry.classList.toggle("is-muted", state.activeFieldId !== "all" && state.activeFieldId !== fieldId);
    entry.classList.toggle("is-active", state.activeFieldId === fieldId);
  });

  const activePolygons = mapLayers.get(state.activeFieldId);
  if (activePolygons?.length) {
    zoomSvgToPolygons(activePolygons);
    activePolygons.forEach((polygon) => fieldMap.appendChild(polygon));
    const activeLabel = mapLayers.get(`${state.activeFieldId}:label`);
    if (activeLabel) fieldMap.appendChild(activeLabel);
  } else {
    fieldMap.setAttribute("viewBox", fullMapViewBox);
  }
}

function getPolygonLabelPoint(coordinates, project) {
  if (!coordinates?.length) return null;
  const points = coordinates.map(([lat, lng]) => {
    const [x, y] = project(lat, lng);
    return { x, y };
  });
  return points.reduce((center, point) => ({
    x: center.x + point.x / points.length,
    y: center.y + point.y / points.length,
  }), { x: 0, y: 0 });
}

function fitMapToFields() {
  state.activeFieldId = "all";
  saveState();
  render();
  switchTab("map");
}

function zoomSvgToPolygons(polygons) {
  const points = polygons.flatMap((polygon) => polygon.getAttribute("points").trim().split(/\s+/).map((point) => {
    const [x, y] = point.split(",").map(Number);
    return { x, y };
  })).filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
  if (!points.length) return;

  const bounds = points.reduce((box, point) => ({
    minX: Math.min(box.minX, point.x),
    maxX: Math.max(box.maxX, point.x),
    minY: Math.min(box.minY, point.y),
    maxY: Math.max(box.maxY, point.y),
  }), {
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity,
  });
  const pad = Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, 18);
  const x = Math.max(bounds.minX - pad, 0);
  const y = Math.max(bounds.minY - pad, 0);
  const width = Math.max(bounds.maxX - bounds.minX + pad * 2, 40);
  const height = Math.max(bounds.maxY - bounds.minY + pad * 2, 40);
  fieldMap.setAttribute("viewBox", `${x} ${y} ${width} ${height}`);
}

function getCoordinateBounds(fields) {
  const points = fields.flatMap((field) => getFieldPolygons(field)).flat();
  if (!points.length) return null;
  return points.reduce((bounds, [lat, lng]) => ({
    minLat: Math.min(bounds.minLat, lat),
    maxLat: Math.max(bounds.maxLat, lat),
    minLng: Math.min(bounds.minLng, lng),
    maxLng: Math.max(bounds.maxLng, lng),
  }), {
    minLat: Infinity,
    maxLat: -Infinity,
    minLng: Infinity,
    maxLng: -Infinity,
  });
}

function createProjector(bounds, width, height, padding) {
  const lngSpan = Math.max(bounds.maxLng - bounds.minLng, 0.000001);
  const latSpan = Math.max(bounds.maxLat - bounds.minLat, 0.000001);
  const xScale = (width - padding * 2) / lngSpan;
  const yScale = (height - padding * 2) / latSpan;
  const scale = Math.min(xScale, yScale);
  const mapWidth = lngSpan * scale;
  const mapHeight = latSpan * scale;
  const xOffset = (width - mapWidth) / 2;
  const yOffset = (height - mapHeight) / 2;

  return (lat, lng) => [
    xOffset + (lng - bounds.minLng) * scale,
    yOffset + (bounds.maxLat - lat) * scale,
  ];
}

function bindDeleteButtons() {
  document.querySelectorAll("[data-delete]").forEach((button) => {
    button.addEventListener("click", () => deleteRecord(button.dataset.delete, button.dataset.id));
  });
}

function getActiveFields() {
  if (state.activeFieldId === "all") return state.fields;
  return state.fields.filter((field) => field.id === state.activeFieldId);
}

function getActiveFieldIds() {
  return getActiveFields().map((field) => field.id);
}

function getSelectedFieldIds(containerId) {
  return [...els[containerId].querySelectorAll("input:checked")].map((input) => input.value);
}

function overlapsActiveFields(item, activeIds) {
  return item.fieldIds.some((id) => activeIds.includes(id));
}

function renderFieldTags(fieldIds) {
  return fieldIds.map((id) => {
    const field = state.fields.find((item) => item.id === id);
    return field ? `<span>${escapeHtml(field.zone || "未分片区")} / ${escapeHtml(field.name)} · ${formatNumber(getFieldAreaMu(field))}亩</span>` : "";
  }).join("");
}

function getTotalAreaMu() {
  return state.fields.reduce((sum, field) => sum + getFieldAreaMu(field), 0);
}

function getFieldsAreaMu(fields) {
  return fields.reduce((sum, field) => sum + getFieldAreaMu(field), 0);
}

function getFieldAreaMu(field) {
  return getFieldPolygons(field).reduce((sum, polygon) => sum + polygonAreaSquareMeters(polygon), 0) / 666.6667;
}

function getFieldPolygons(field) {
  if (field.polygons?.length) return field.polygons.filter((polygon) => polygon.length >= 3);
  return field.coordinates?.length ? [field.coordinates] : [];
}

function getLargestPolygon(polygons) {
  return polygons.reduce((largest, polygon) => (
    polygonAreaSquareMeters(polygon) > polygonAreaSquareMeters(largest) ? polygon : largest
  ), polygons[0]);
}

function polygonAreaSquareMeters(coordinates) {
  if (coordinates.length < 3) return 0;
  const originLat = coordinates.reduce((sum, [lat]) => sum + lat, 0) / coordinates.length;
  const metersPerDegreeLat = 111320;
  const metersPerDegreeLng = 111320 * Math.cos(originLat * Math.PI / 180);
  const points = coordinates.map(([lat, lng]) => ({
    x: lng * metersPerDegreeLng,
    y: lat * metersPerDegreeLat,
  }));

  let area = 0;
  points.forEach((point, index) => {
    const next = points[(index + 1) % points.length];
    area += point.x * next.y - next.x * point.y;
  });
  return Math.abs(area) / 2;
}

function formatNumber(value) {
  return new Intl.NumberFormat("zh-CN", {
    maximumFractionDigits: value >= 100 ? 0 : 1,
  }).format(value);
}

function inferZone(index) {
  const number = index + 1;
  if (number <= 8) return "A片区";
  if (number <= 17) return "B片区";
  return "C片区";
}

function groupFieldsByZone(fields) {
  const groups = new Map();
  fields.forEach((field) => {
    const zone = field.zone || "未分片区";
    if (!groups.has(zone)) groups.set(zone, []);
    groups.get(zone).push(field);
  });
  return [...groups.entries()];
}

function exportRecords() {
  const content = JSON.stringify(state, null, 2);
  const blob = new Blob([content], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${state.base.name || "稻田基地"}-农事记录.json`;
  link.click();
  URL.revokeObjectURL(url);
}

function formatRange(start, end) {
  if (!start && !end) return "";
  const startText = formatDate(start || end);
  const endText = end && end !== start ? formatDate(end) : "";
  return endText ? `${startText} 至 ${endText}` : startText;
}

function formatDate(value) {
  if (!value) return "";
  const dateOnly = String(value).slice(0, 10);
  const date = new Date(`${dateOnly}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function formatDateTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function createId() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
