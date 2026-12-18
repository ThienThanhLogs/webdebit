# Phông của bộ quét bố cục

`DejaVuSans.woff` và `DejaVuSans-Bold.woff` là DejaVu Sans (giấy phép ở `LICENSE_DEJAVU`) cắt còn chữ Latin, tiếng Việt, dấu
câu, tiền tệ, mũi tên và ký hiệu. Bộ quét `scripts/quet-bo-cuc.js` nhúng hai file này vào mọi bản thử để kết quả không phụ thuộc
phông của máy ([lý do](../../docs/development.md#quét-bố-cục-cả-web)). Đổi file thì bề rộng chữ đổi: làm lại mức trần
(`node scripts/quet-bo-cuc.js --update` chỉ hạ, nên đổi phông phải xóa file mức trần rồi `--update` và nói rõ trong PR).

Dựng lại từ `DejaVuSans.ttf` và `DejaVuSans-Bold.ttf` của matplotlib (`mpl-data/fonts/ttf`) bằng fontTools (`fontTools.subset`,
`flavor = "woff"`, `hinting = False`) với dải: U+0020-007E, 00A0-024F, 0300-036F, 1E00-1EFF, 2000-206F, 20A0-20CF, 2100-214F,
2190-21FF, 2200-22FF, 2300-23FF, 25A0-25FF, 2600-26FF, 2700-27BF, FE0F.
