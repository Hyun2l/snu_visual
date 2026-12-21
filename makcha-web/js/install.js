// 휴대폰 홈 화면에 추가 (☰ 메뉴). 안드로이드·PC 크롬은 설치 창을 바로 띄우고, 아이폰은 방법을 알려 준다
window.INSTALL = (() => {
  let evt = null;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); evt = e; });
  addEventListener('appinstalled', () => { evt = null; });
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const alone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  return {
    can: () => !alone() && (!!evt || ios || /Android/.test(navigator.userAgent)),
    ask: (toast) => { if (evt) { evt.prompt(); evt = null; } else toast(ios ? '공유 버튼을 누르고 "홈 화면에 추가"를 골라 주세요' : '브라우저 메뉴에서 "홈 화면에 추가"를 골라 주세요'); },
  };
})();
