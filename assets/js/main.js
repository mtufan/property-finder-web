import {
  getTrackedItems,
  openEnquiryModal,
  closeEnquiryModal,
  saveEnquiryModal,
  quickStageChange,
  toggleCompetingOffer,
  quickAddNote,
  renderEnquiriesTab,
  setEnqFilter,
  updateEnqTabBadge,
} from './enquiries.js';
import {
  applySavedSearch,
  applySortSelect,
  clearAllFilters,
  closeActionModal,
  closeFiltersDrawer,
  closeGalleryLightbox,
  closePopover,
  confirmActionModal,
  confirmRejectBuildingModal,
  createSavedSearchFromCurrent,
  deleteActiveSavedSearch,
  loadDefaultSoftFilters,
  onCustomDateRangeChange,
  onDateWindowPresetChange,
  openActionModal,
  openFiltersDrawer,
  openGalleryLightbox,
  openPopover,
  removeFilterChip,
  renameActiveSavedSearch,
  render,
  renderPopoverList,
  restoreItem,
  saveDefaultSoftFilters,
  scheduleRender,
  selectAllPopover,
  setGalleryMode,
  setPage,
  setPageSize,
  setPopoverExcludeMode,
  setPopoverSort,
  stepGallery,
  syncMobileFilterInputs,
  toggleBuildingGroup,
  togglePopoverCountSort,
  toggleQuick2Bath,
  toggleQuickDrops,
  toggleSort,
  updateActiveSavedSearch,
  applyQuickRentPreset,
} from './explorer.js';
import { checkLiveServer, hydrateHardFilterForm, pinExemptPid, runDiagnosticLookup, saveHardFilters } from './hard_filters.js';
import {
  addPreferredArea,
  drillMapBorough,
  drillMapRegion,
  filterTableByOutcodesOrBorough,
  initAndRenderMap,
  loadAreasData,
  postAreaAction,
  quickAreaAction,
  removePreferredArea,
  renderMapLayer,
  renderMapPinOverlay,
  renderRulesEditor,
  resetMapDrill,
  saveAllRules,
  setMapMode,
  syncMapPinFilterBtn,
  toggleAreaOverride,
  toggleMapPinFilter,
  togglePrefEditor,
  toggleTubeLinesOverlay,
} from './map.js';
import {
  loadAlertsInbox,
  loadJobsStatus,
  markAllAlertsRead,
  markAlertRead,
  openAlertsModal,
  refreshNotificationsTab,
  setAlertsFilter,
} from './notifications.js';
import {
  hooks,
  loadControlCenterData,
  state,
  switchProfile,
  switchTab,
} from './state.js';
import {
  autoSaveCurrentCardTags,
  fetchVisionStatusBadge,
  forceVisionRetrain,
  loadNextFreshVisionBatch,
  loadVisionBatch,
  resetVisionSeenAndLoad,
  setPhotoTagDirect,
  stepVisionCard,
  submitSelectedGuiltyPhotos,
  submitVisionLabel,
  toggleGuiltyPhoto,
} from './vision.js';

// Wire cross-module hooks
Object.assign(hooks, {
  render,
  renderEnquiriesTab,
  initAndRenderMap,
  loadVisionBatch,
  refreshNotificationsTab,
  loadDefaultSoftFilters,
  hydrateHardFilterForm,
  checkLiveServer,
  syncMapPinFilterBtn,
  setMapMode,
  loadControlCenterData,
});

// Expose all inline HTML event handlers on window
Object.assign(window, {
  switchTab,
  switchProfile,
  loadControlCenterData,
  getTrackedItems,
  updateEnqTabBadge,
  setEnqFilter,
  openEnquiryModal,
  closeEnquiryModal,
  saveEnquiryModal,
  quickStageChange,
  toggleCompetingOffer,
  quickAddNote,
  renderEnquiriesTab,
  hydrateHardFilterForm,
  checkLiveServer,
  saveHardFilters,
  openPopover,
  closePopover,
  togglePopoverCountSort,
  setPopoverSort,
  setPopoverExcludeMode,
  renderPopoverList,
  selectAllPopover,
  applySortSelect,
  toggleSort,
  syncMobileFilterInputs,
  openFiltersDrawer,
  closeFiltersDrawer,
  toggleQuick2Bath,
  toggleQuickDrops,
  applyQuickRentPreset,
  runDiagnosticLookup,
  pinExemptPid,
  removeFilterChip,
  clearAllFilters,
  onDateWindowPresetChange,
  onCustomDateRangeChange,
  toggleBuildingGroup,
  scheduleRender,
  setPage,
  setPageSize,
  render,
  openActionModal,
  confirmRejectBuildingModal,
  closeActionModal,
  confirmActionModal,
  restoreItem,
  openGalleryLightbox,
  closeGalleryLightbox,
  setGalleryMode,
  stepGallery,
  applySavedSearch,
  createSavedSearchFromCurrent,
  updateActiveSavedSearch,
  renameActiveSavedSearch,
  deleteActiveSavedSearch,
  saveDefaultSoftFilters,
  initAndRenderMap,
  setMapMode,
  resetMapDrill,
  drillMapRegion,
  drillMapBorough,
  filterTableByOutcodesOrBorough,
  renderMapLayer,
  toggleTubeLinesOverlay,
  toggleMapPinFilter,
  renderMapPinOverlay,
  loadAreasData,
  renderRulesEditor,
  postAreaAction,
  quickAreaAction,
  saveAllRules,
  togglePrefEditor,
  toggleAreaOverride,
  removePreferredArea,
  addPreferredArea,
  fetchVisionStatusBadge,
  resetVisionSeenAndLoad,
  loadNextFreshVisionBatch,
  stepVisionCard,
  loadVisionBatch,
  toggleGuiltyPhoto,
  setPhotoTagDirect,
  submitSelectedGuiltyPhotos,
  submitVisionLabel,
  forceVisionRetrain,
  loadAlertsInbox,
  loadJobsStatus,
  refreshNotificationsTab,
  setAlertsFilter,
  markAlertRead,
  markAllAlertsRead,
  openAlertsModal,
});

// Global document listeners
document.addEventListener('click', (e) => {
  const pop = document.getElementById('ms-popover');
  if (pop && !pop.classList.contains('hidden') && !pop.contains(e.target)) closePopover();
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') closeFiltersDrawer();

  const gm = document.getElementById('gallery-modal');
  if (gm && !gm.classList.contains('hidden')) {
    if (ev.key === 'Escape') closeGalleryLightbox();
    if (ev.key === 'ArrowLeft') stepGallery(-1);
    if (ev.key === 'ArrowRight') stepGallery(1);
    return;
  }

  const visPanel = document.getElementById('panel-vision');
  if (!visPanel || visPanel.classList.contains('hidden')) return;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName || '')) return;
  if (ev.key === 'Enter' || ev.key === 'ArrowRight') {
    ev.preventDefault();
    stepVisionCard(1);
  } else if (ev.key === 'ArrowLeft') {
    ev.preventDefault();
    stepVisionCard(-1);
  } else if (ev.key === ' ' || ev.key === '3') {
    ev.preventDefault();
    submitVisionLabel('KEEP_GOOD_BUILDING');
  } else if (ev.key === '1') {
    submitVisionLabel('OUTSIDE_UGLY');
  } else if (ev.key === '2') {
    submitVisionLabel('SUB_FIRST_FLOOR');
  } else if (ev.key === '4') {
    submitVisionLabel('UNSURE_INTERIOR_ONLY');
  }
});

document.addEventListener('paste', (ev) => {
  const visPanel = document.getElementById('panel-vision');
  if (!visPanel || visPanel.classList.contains('hidden')) return;
  if (!state.VISION_BATCH.length || state.VISION_IDX >= state.VISION_BATCH.length) return;
  const items = ev.clipboardData?.items || [];
  for (const item of items) {
    if (item.type && item.type.startsWith('image/')) {
      const blob = item.getAsFile();
      if (!blob) continue;
      const reader = new FileReader();
      reader.onload = () => {
        const cur = state.VISION_BATCH[state.VISION_IDX];
        if (!cur) return;
        cur.photos = cur.photos || [];
        const newIdx = cur.photos.length;
        cur.photos.push({
          url: '',
          image_base64: String(reader.result || ''),
          caption: '📍 Street View Paste',
        });
        state.VISION_SELECTED_PHOTOS.set(newIdx, 'OUTSIDE_UGLY');
        autoSaveCurrentCardTags();
      };
      reader.readAsDataURL(blob);
      break;
    }
  }
});

// Boot Control Center
loadControlCenterData();
fetchVisionStatusBadge();
loadAlertsInbox();
