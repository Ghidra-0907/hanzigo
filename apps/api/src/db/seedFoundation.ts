import type { AppDatabase } from './database.js';

export async function seedFoundationMetadata(db: AppDatabase): Promise<void> {
  const b = (v: boolean) => (db.dialect === 'postgres' ? (v as unknown as number) : v ? 1 : 0);

  const licenses = [
    {
      id: 'lic_cc_by_sa_4',
      code: 'CC-BY-SA-4.0',
      name: 'Creative Commons Attribution-ShareAlike 4.0 International',
      url: 'https://creativecommons.org/licenses/by-sa/4.0/',
      requiresAttribution: b(true),
      requiresShareAlike: b(true),
      allowsCommercial: b(true),
      allowsRedistribution: b(true),
    },
    {
      id: 'lic_mit',
      code: 'MIT',
      name: 'MIT License',
      url: 'https://opensource.org/licenses/MIT',
      requiresAttribution: b(true),
      requiresShareAlike: b(false),
      allowsCommercial: b(true),
      allowsRedistribution: b(true),
    },
    {
      id: 'lic_lgpl_arphic',
      code: 'LGPL-2.1-ARPHIC',
      name: 'GNU LGPL v2.1 & Arphic Public License',
      url: 'https://github.com/skishore/makemeahanzi/blob/master/LICENSE',
      requiresAttribution: b(true),
      requiresShareAlike: b(true),
      allowsCommercial: b(true),
      allowsRedistribution: b(true),
    },
  ];

  for (const lic of licenses) {
    await db.run(
      `INSERT INTO data_licenses
       (id, code, name, url, requires_attribution, requires_share_alike, allows_commercial, allows_redistribution)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO NOTHING`,
      [
        lic.id,
        lic.code,
        lic.name,
        lic.url,
        lic.requiresAttribution,
        lic.requiresShareAlike,
        lic.allowsCommercial,
        lic.allowsRedistribution,
      ]
    );
  }

  const sources = [
    {
      id: 'src_hanzigo_editorial',
      code: 'HANZIGO_EDITORIAL',
      name: 'HanziGo Vietnamese Pedagogical Content Team',
      url: 'https://github.com/Ghidra-0907/hanzigo',
      licenseId: 'lic_cc_by_sa_4',
      attribution: 'Biên soạn và kiểm duyệt tiếng Việt bởi đội ngũ nội dung HanziGo (CC BY-SA 4.0).',
      notes: 'Nghĩa tiếng Việt, giải thích ngữ pháp, hội thoại, đoạn văn đọc hiểu và đề kiểm tra.',
    },
    {
      id: 'src_cc_cedict',
      code: 'CC_CEDICT',
      name: 'CC-CEDICT Chinese-English Dictionary',
      url: 'https://cc-cedict.org/',
      licenseId: 'lic_cc_by_sa_4',
      attribution: 'CC-CEDICT © MDBG / CC-CEDICT contributors (CC BY-SA 4.0).',
      notes: 'Đối chiếu chữ Hán giản thể, phồn thể, Pinyin thanh điệu và nghĩa tiếng Anh bổ trợ.',
    },
    {
      id: 'src_makemeahanzi',
      code: 'MAKEMEAHANZI',
      name: 'Make Me a Hanzi / Hanzi Writer Data',
      url: 'https://github.com/skishore/makemeahanzi',
      licenseId: 'lic_lgpl_arphic',
      attribution: 'Make Me a Hanzi © Shaunak Kishore & Arphic Technology Co., Ltd. (LGPL-2.1 / Arphic Public License).',
      notes: 'Tọa độ đường nét SVG và trục viết chữ Hán phục vụ Luyện viết.',
    },
  ];

  for (const s of sources) {
    await db.run(
      `INSERT INTO data_sources
       (id, code, name, url, license_id, attribution_text, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO NOTHING`,
      [s.id, s.code, s.name, s.url, s.licenseId, s.attribution, s.notes]
    );
  }

  await db.run(
    `INSERT INTO dataset_versions
     (id, source_id, version_tag, hsk_version, record_count, checksum)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO NOTHING`,
    ['ds_hanzigo_v1_0', 'src_hanzigo_editorial', '2026.12.1', '2.0+3.0', 0, 'foundation-v1']
  );
}
