export function setUpPostLists() {
  document.querySelectorAll<HTMLElement>('.homePage').forEach((home) => {
    if (home.dataset.viewControllerReady) return;

    home.dataset.viewControllerReady = 'true';
    home.querySelectorAll<HTMLButtonElement>('[data-view-option]').forEach((button) => {
      button.addEventListener('click', () => {
        const view = button.dataset.viewOption;
        if (!view) return;

        home.dataset.view = view;
        home.querySelectorAll<HTMLButtonElement>('[data-view-option]').forEach((item) => {
          const active = item === button;
          item.classList.toggle('active', active);
          item.setAttribute('aria-pressed', String(active));
        });
      });
    });
  });

  document.querySelectorAll<HTMLImageElement>('.postThumbnail > img[data-loaded="false"]').forEach((image) => {
    const reveal = () => {
      image.dataset.loaded = 'true';
    };

    if (image.complete && image.naturalWidth > 0) {
      reveal();
    } else {
      image.addEventListener('load', reveal, { once: true });
    }
  });
}
