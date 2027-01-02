import '../stories/adapters/thanh-phan-that.js';

const size = (name, width, height) => ({ name, styles: { width: `${width}px`, height: `${height}px` }, type: width < 500 ? 'mobile' : width < 1101 ? 'tablet' : 'desktop' });

export default {
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    controls: { expanded: true, sort: 'none' },
    docs: { codePanel: false },
    // Các khổ màn đã dùng khi đo giao diện Sổ khách, cộng hai khổ của bộ quét bố cục.
    viewport: { options: {
      m1920: size('1920×1080 · màn rộng', 1920, 1080), m1440: size('1440×900', 1440, 900), m1280: size('1280×800 · máy văn phòng', 1280, 800),
      m1265: size('1265×560 · cửa sổ thấp', 1265, 560), m800: size('800×900 · máy tính bảng', 800, 900), m390: size('390×844 · điện thoại', 390, 844),
    } },
    backgrounds: { options: { trang: { name: 'Nền trang (--page)', value: 'var(--page)' }, the: { name: 'Nền thẻ (--surface)', value: 'var(--surface)' } } },
  },
};
