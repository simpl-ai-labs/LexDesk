'use strict';
window.initLexDeskModals = function ({ $, send, host, state, renderTabs, showToast }) {
  function openBuilderModal() {
    state.hasPickedMedia = false;
    send({ t: 'clearPickedMedia' });
    $('bMediaLabel').textContent = 'Без файла (используется градиент ниже)';
    $('builderModal').hidden = false;
  }

  $('openCustomBtn').addEventListener('click', () => {
    state.tab = 'custom';
    renderTabs();
    openBuilderModal();
  });
  $('bPickMediaBtn').addEventListener('click', () => send({ t: 'pickMedia' }));
  $('bCancelBtn').addEventListener('click', () => { $('builderModal').hidden = true; });
  $('bCreateBtn').addEventListener('click', () => {
    $('builderModal').hidden = true;
    send({
      t: 'createBuilderTheme',
      title: $('bTitle').value.trim() || 'Моя тема',
      usePickedMedia: !!state.hasPickedMedia,
      bgPreset: $('bBgPreset').value,
      islandStyle: Number($('bIslandStyle').value),
      particles: Number($('bParticles').value)
    });
  });

  function setShareBusy(kind) {
    $('shareImgBtn').disabled = $('shareVidBtn').disabled = !!kind;
    $('shareImgText').textContent = kind === 'img' ? 'Создание…' : 'Поделиться картинкой';
    $('shareVidText').textContent = kind === 'vid' ? 'Подготовка…' : 'Поделиться видео';
  }

  function showShareModal(r) {
    setShareBusy(null);
    if (!r.ok) { showToast(r.msg || 'Ошибка создания файла'); return; }
    const isVid = r.kind === 'video';
    $('shareModalTitle').textContent = isVid ? 'Видео рабочего стола готово' : 'Снимок рабочего стола готов';
    $('sharePreviewImg').hidden = isVid;
    $('sharePreviewVid').hidden = !isVid;
    if (isVid) { $('sharePreviewVid').src = r.url; $('sharePreviewVid').poster = r.thumb || ''; }
    else { $('sharePreviewImg').src = r.thumb; }
    $('shareSavedPath').textContent = r.path ? ('Сохранено: ' + r.path) : '';
    $('shareModal').hidden = false;
  }

  $('shareImgBtn').addEventListener('click', () => {
    setShareBusy('img');
    if (host) { send({ t: 'share' }); return; }
    setTimeout(() => {
      try {
        const r = $('previewFrame').contentWindow.desklandSnapshot();
        showShareModal({ ok: true, thumb: r.thumb });
      } catch (err) { showShareModal({ ok: false, msg: err.message }); }
    }, 30);
  });
  $('shareVidBtn').addEventListener('click', () => {
    setShareBusy('vid');
    if (host) send({ t: 'shareVideo' });
  });

  $('shareRevealBtn').addEventListener('click', () => send({ t: 'revealShare' }));
  $('shareOpenBtn').addEventListener('click', () => send({ t: 'openShare' }));
  $('shareDoneBtn').addEventListener('click', () => { $('shareModal').hidden = true; $('sharePreviewVid').pause(); });

  $('helpBtn').addEventListener('click', () => { $('helpModal').hidden = false; });
  $('helpCloseBtn').addEventListener('click', () => { $('helpModal').hidden = true; });
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      $('builderModal').hidden = true;
      $('shareModal').hidden = true;
      $('helpModal').hidden = true;
    }
  });

  return { openBuilderModal, showShareModal };
};
