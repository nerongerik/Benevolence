export const ExportErrorCode = Object.freeze({
  IMAGE_SIZE: 'image-size',
  IMAGE_LOAD: 'image-load',
  CAPTURE: 'capture',
  SHARING_UNAVAILABLE: 'sharing-unavailable',
  SHARE: 'share',
  SAVE_PERMISSION: 'save-permission',
  SAVE_PERMISSION_PERMANENT: 'save-permission-permanent',
  SAVE: 'save',
});

export const createWisdomExportCoordinator = ({
  getImageSize, isSharingAvailable, capture, share, save, release,
  needsSavePermission = false, getSavePermission, requestSavePermission, onState, onComplete,
}) => {
  let generation = 0;
  let input = null;
  let stage = 'idle';
  let imageReady = false;
  let layoutReady = false;
  let size = null;
  const current = ticket => ticket === generation;
  const emit = (ticket, status, extra = {}) => {
    if (current(ticket)) onState({ session: ticket, status, ...extra });
  };
  const fail = (ticket, error) => {
    if (!current(ticket)) return;
    stage = 'error';
    emit(ticket, 'error', { error });
  };

  const run = async ticket => {
    if (!current(ticket) || stage !== 'composing' || !imageReady || !layoutReady) return;
    stage = 'working';
    emit(ticket, input.destination === 'save' ? 'saving' : 'sharing', { destination: input.destination, size });
    let uri = null;
    try {
      if (input.destination === 'share') {
        let available;
        try {
          available = await isSharingAvailable();
        } catch {
          fail(ticket, ExportErrorCode.SHARING_UNAVAILABLE);
          return;
        }
        if (!current(ticket)) return;
        if (!available) {
          fail(ticket, ExportErrorCode.SHARING_UNAVAILABLE);
          return;
        }
      } else if (needsSavePermission) {
        let permission;
        try {
          permission = await getSavePermission();
          if (!permission.granted && permission.canAskAgain) permission = await requestSavePermission();
        } catch {
          fail(ticket, ExportErrorCode.SAVE_PERMISSION);
          return;
        }
        if (!current(ticket)) return;
        if (!permission.granted) {
          fail(ticket, permission.canAskAgain
            ? ExportErrorCode.SAVE_PERMISSION
            : ExportErrorCode.SAVE_PERMISSION_PERMANENT);
          return;
        }
      }
      try {
        uri = await capture(input.captureTarget(), size);
        if (!uri) throw new Error('Capture did not return a file.');
      } catch {
        fail(ticket, ExportErrorCode.CAPTURE);
        return;
      }
      if (!current(ticket)) return;
      try {
        if (input.destination === 'save') await save(uri);
        else await share(uri, input.dialogTitle);
      } catch {
        fail(ticket, input.destination === 'save' ? ExportErrorCode.SAVE : ExportErrorCode.SHARE);
        return;
      }
      if (current(ticket)) {
        stage = 'success';
        emit(ticket, 'success', { destination: input.destination, size });
        onComplete(input.destination);
      }
    } finally {
      if (uri) {
        try { await release(uri); } catch {}
      }
    }
  };

  const open = nextInput => {
    const ticket = ++generation;
    input = { destination: 'share', ...nextInput };
    stage = 'loading';
    imageReady = false;
    layoutReady = false;
    size = null;
    emit(ticket, 'loading');
    Promise.resolve().then(() => getImageSize(nextInput.imageUrl)).then(value => {
      if (!current(ticket)) return;
      if (!Number.isFinite(value?.width) || value.width <= 0 ||
        !Number.isFinite(value?.height) || value.height <= 0) {
        fail(ticket, ExportErrorCode.IMAGE_SIZE);
        return;
      }
      size = value;
      stage = 'composing';
      emit(ticket, 'composing', { size });
    }).catch(() => fail(ticket, ExportErrorCode.IMAGE_SIZE));
    return ticket;
  };

  return {
    open,
    retry: () => input && open(input),
    cancel: () => {
      generation += 1;
      stage = 'idle';
    },
    imageLoaded: ticket => {
      if (!current(ticket) || stage !== 'composing') return;
      imageReady = true;
      run(ticket);
    },
    layoutReady: ticket => {
      if (!current(ticket) || stage !== 'composing') return;
      layoutReady = true;
      run(ticket);
    },
    imageFailed: ticket => {
      if (current(ticket) && stage === 'composing') fail(ticket, ExportErrorCode.IMAGE_LOAD);
    },
  };
};
