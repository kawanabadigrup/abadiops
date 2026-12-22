export const FMA_OPENAPI_SPEC = {
  openapi: '3.1.0',
  info: {
    title: 'FMA (Fuel Management App) API',
    version: '1.0.0',
    description:
      'REST API resmi Cloudflare Worker `abadiops-fma` (site BUPR). Seluruh transaksi harian diteruskan dengan Bearer JWT pengguna ke Supabase schema `fma` sehingga RLS & `auth.uid()` tetap ditegakkan secara native, sedangkan integrasi Accurate Online dan manajemen akun dijalankan dengan `service_role`.',
  },
  servers: [
    { url: 'https://fma.abadiops.com', description: 'Production (Cloudflare Workers)' },
    { url: 'http://localhost:8787', description: 'Local Wrangler Dev' },
  ],
  tags: [
    { name: 'System', description: 'Status layanan dan spesifikasi OpenAPI' },
    { name: 'Auth', description: 'Login username + PIN/password dan profil aktif' },
    { name: 'Refs & Overview', description: 'Unit, gudang, preset liter, dashboard, dan monitoring BBM' },
    { name: 'Issues & Approvals', description: 'Pengisian BBM offline-first, approval 2 tingkat (L1 -> L2), koreksi, tolak, batal, dan sync Accurate' },
    { name: 'Sync', description: 'Trigger sinkron manual antara Supabase `fma` dan Accurate Online' },
    { name: 'Accurate', description: 'Pengujian koneksi, referensi, dan preview payload Accurate Online' },
    { name: 'Admin Users', description: 'Kelola akun Supabase Auth & profil `fma.profiles`' },
    { name: 'Admin Master Data', description: 'Kelola data master unit, gudang BBM, dan pengaturan aplikasi (khusus admin)' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Access token dari `POST /api/auth/login` (Supabase Auth JWT).',
      },
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        required: ['ok', 'error'],
        properties: {
          ok: { type: 'boolean', const: false },
          error: { type: 'string' },
          kind: { type: 'string' },
        },
      },
      Profile: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          username: { type: 'string' },
          name: { type: 'string' },
          role: {
            type: 'string',
            enum: ['fuelman', 'pengawas_produksi', 'pengawas_hrga', 'pengawas_fuel', 'admin'],
          },
          is_active: { type: 'boolean' },
          default_warehouse_id: { type: ['string', 'null'], format: 'uuid' },
        },
      },
      Unit: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          code: { type: 'string' },
          kind: { type: 'string' },
          display_group: { type: 'string', enum: ['EXCA', 'DOZER', 'DT', 'SUPPORT'] },
          tank_capacity: { type: 'number' },
          min_lph: { type: ['number', 'null'] },
          max_lph: { type: ['number', 'null'] },
          is_active: { type: 'boolean' },
        },
      },
      Warehouse: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          code: { type: 'string' },
          name: { type: 'string' },
          kind: { type: 'string' },
          capacity: { type: 'number' },
          accurate_stock_snapshot: { type: ['number', 'null'] },
          is_active: { type: 'boolean' },
        },
      },
      FuelIssue: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          client_uuid: { type: 'string', format: 'uuid' },
          code: { type: 'string' },
          unit_id: { type: 'string', format: 'uuid' },
          warehouse_id: { type: 'string', format: 'uuid' },
          liter: { type: 'number' },
          hm: { type: 'integer' },
          hm_prev: { type: ['integer', 'null'] },
          hm_naik: { type: ['integer', 'null'] },
          l_per_jam: { type: ['number', 'null'] },
          filled_at: { type: 'string', format: 'date-time' },
          notes: { type: 'string' },
          status: {
            type: 'string',
            enum: ['menunggu_l1', 'menunggu_l2', 'disetujui', 'ditolak', 'dibatalkan'],
          },
          sync_status: {
            type: ['string', 'null'],
            enum: ['pending', 'sending', 'synced', 'failed', null],
          },
          warnings: { type: 'array', items: { type: 'object' } },
          accurate_ia_no: { type: ['string', 'null'] },
        },
      },
      FuelIssueEvent: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          issue_id: { type: 'string', format: 'uuid' },
          actor_id: { type: 'string', format: 'uuid' },
          action: { type: 'string' },
          reason: { type: ['string', 'null'] },
          before_data: { type: ['object', 'null'] },
          after_data: { type: ['object', 'null'] },
          created_at: { type: 'string', format: 'date-time' },
        },
      },
    },
  },
  paths: {
    '/api/sehat': {
      get: {
        tags: ['System'],
        summary: 'Cek kesehatan Worker FMA',
        responses: {
          '200': {
            description: 'Worker sehat',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    ok: { type: 'boolean' },
                    service: { type: 'string' },
                    site: { type: 'string' },
                    hasSupabase: { type: 'boolean' },
                    hasAccurate: { type: 'boolean' },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/openapi.json': {
      get: {
        tags: ['System'],
        summary: 'Spesifikasi OpenAPI 3.1 (JSON)',
        responses: { '200': { description: 'Dokumen OpenAPI 3.1' } },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Login dengan username dan PIN/password',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['username', 'password'],
                properties: {
                  username: { type: 'string', example: 'fuelman1' },
                  password: { type: 'string', example: '123456' },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Berhasil login',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    ok: { type: 'boolean' },
                    access_token: { type: 'string' },
                    refresh_token: { type: ['string', 'null'] },
                    expires_at: { type: ['integer', 'null'] },
                    user: { type: 'object' },
                    profile: { $ref: '#/components/schemas/Profile' },
                  },
                },
              },
            },
          },
          '400': { description: 'Input tidak lengkap', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          '401': { description: 'Kredensial salah', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          '403': { description: 'Akun nonaktif', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/api/auth/refresh': {
      post: {
        tags: ['Auth'],
        summary: 'Perbarui access token menggunakan refresh token (login sekali per perangkat)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['refresh_token'],
                properties: {
                  refresh_token: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Sesi diperbarui',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    ok: { type: 'boolean' },
                    access_token: { type: 'string' },
                    refresh_token: { type: 'string' },
                    expires_at: { type: ['integer', 'null'] },
                    user: { type: 'object' },
                    profile: { $ref: '#/components/schemas/Profile' },
                  },
                },
              },
            },
          },
          '400': { description: 'refresh_token kosong', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          '401': { description: 'Sesi kedaluwarsa', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          '403': { description: 'Akun nonaktif', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/api/me': {
      get: {
        tags: ['Auth'],
        summary: 'Ambil profil pengguna yang sedang login',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Profil aktif',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    ok: { type: 'boolean' },
                    user: { type: 'object' },
                    profile: { $ref: '#/components/schemas/Profile' },
                  },
                },
              },
            },
          },
          '401': { description: 'Token tidak valid', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/api/refs': {
      get: {
        tags: ['Refs & Overview'],
        summary: 'Daftar unit dan gudang BBM aktif',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Referensi aktif',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    ok: { type: 'boolean' },
                    units: { type: 'array', items: { $ref: '#/components/schemas/Unit' } },
                    warehouses: { type: 'array', items: { $ref: '#/components/schemas/Warehouse' } },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/units/{id}/presets': {
      get: {
        tags: ['Refs & Overview'],
        summary: 'Preset liter cepat untuk unit',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          '200': {
            description: 'Tiga preset liter cepat',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    ok: { type: 'boolean' },
                    unit_id: { type: 'string', format: 'uuid' },
                    presets: { type: 'array', items: { type: 'integer' } },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/dashboard': {
      get: {
        tags: ['Refs & Overview'],
        summary: 'Ringkasan dashboard BBM',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'days', in: 'query', schema: { type: 'integer', default: 7, minimum: 1, maximum: 90 } },
        ],
        responses: {
          '200': { description: 'Hasil RPC `fma.dash_overview`' },
        },
      },
    },
    '/api/monitoring': {
      get: {
        tags: ['Refs & Overview'],
        summary: 'Ringkasan monitoring stok dan anomali unit',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Hasil RPC `fma.monitor_overview`' },
        },
      },
    },
    '/api/issues': {
      get: {
        tags: ['Issues & Approvals'],
        summary: 'Daftar transaksi pengisian BBM',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'status', in: 'query', schema: { type: 'string', enum: ['menunggu_l1', 'menunggu_l2', 'disetujui', 'ditolak', 'dibatalkan'] } },
          { name: 'unit_id', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'warehouse_id', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 50, minimum: 1, maximum: 200 } },
          { name: 'offset', in: 'query', schema: { type: 'integer', default: 0, minimum: 0 } },
        ],
        responses: {
          '200': {
            description: 'Daftar transaksi',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    ok: { type: 'boolean' },
                    issues: { type: 'array', items: { $ref: '#/components/schemas/FuelIssue' } },
                  },
                },
              },
            },
          },
        },
      },
      post: {
        tags: ['Issues & Approvals'],
        summary: 'Submit pengisian BBM baru (idempoten per `client_uuid`; khusus non-admin)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['client_uuid', 'unit_id', 'warehouse_id', 'liter', 'hm', 'filled_at'],
                properties: {
                  client_uuid: { type: 'string', format: 'uuid' },
                  unit_id: { type: 'string', format: 'uuid' },
                  warehouse_id: { type: 'string', format: 'uuid' },
                  liter: { type: 'number', minimum: 0.01 },
                  hm: { type: 'integer', minimum: 0 },
                  filled_at: { type: 'string', format: 'date-time' },
                  notes: { type: 'string' },
                  device_id: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: 'Transaksi dibuat atau dikembalikan ulang (idempoten)' },
          '400': { description: 'Validasi gagal', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          '403': { description: 'Peran admin tidak diizinkan submit pengisian BBM', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/api/issues/bulk-approve': {
      post: {
        tags: ['Issues & Approvals'],
        summary: 'Approve massal (hanya item tanpa peringatan sesuai tingkat peran)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['issue_ids'],
                properties: {
                  issue_ids: { type: 'array', items: { type: 'string', format: 'uuid' }, minItems: 1 },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Jumlah transaksi disetujui',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    ok: { type: 'boolean' },
                    approved_count: { type: 'integer' },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/issues/{id}': {
      get: {
        tags: ['Issues & Approvals'],
        summary: 'Detail transaksi beserta riwayat event',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          '200': {
            description: 'Detail transaksi dan riwayat',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    ok: { type: 'boolean' },
                    issue: { $ref: '#/components/schemas/FuelIssue' },
                    events: { type: 'array', items: { $ref: '#/components/schemas/FuelIssueEvent' } },
                  },
                },
              },
            },
          },
          '404': { description: 'Transaksi tidak ditemukan', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/api/issues/{id}/approve': {
      post: {
        tags: ['Issues & Approvals'],
        summary: 'Approve tunggal (L1 oleh pengawas_fuel, L2 oleh admin) dengan koreksi opsional',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  liter: { type: 'number' },
                  hm: { type: 'integer' },
                  warehouse_id: { type: 'string', format: 'uuid' },
                  notes: { type: 'string' },
                  correction_reason: { type: 'string', description: 'Wajib jika mengubah liter/hm/warehouse_id/notes' },
                },
              },
            },
          },
        },
        responses: { '200': { description: 'Transaksi berhasil di-approve' } },
      },
    },
    '/api/issues/{id}/reject': {
      post: {
        tags: ['Issues & Approvals'],
        summary: 'Tolak transaksi (wajib alasan)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['reason'],
                properties: { reason: { type: 'string' } },
              },
            },
          },
        },
        responses: { '200': { description: 'Transaksi ditolak' } },
      },
    },
    '/api/issues/{id}/cancel': {
      post: {
        tags: ['Issues & Approvals'],
        summary: 'Batalkan transaksi (mengikuti aturan FR-25)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: { reason: { type: 'string' } },
              },
            },
          },
        },
        responses: { '200': { description: 'Transaksi dibatalkan' } },
      },
    },
    '/api/issues/{id}/retry-sync': {
      post: {
        tags: ['Issues & Approvals'],
        summary: 'Jadwalkan ulang sinkronisasi Accurate untuk transaksi gagal',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: { '200': { description: 'Antrean sync dijadwalkan ulang' } },
      },
    },
    '/api/issues/{id}/mark-synced': {
      post: {
        tags: ['Issues & Approvals'],
        summary: 'Tandai manual transaksi sudah tercatat di Accurate (khusus Admin)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['accurate_ia_no'],
                properties: {
                  accurate_ia_no: { type: 'string' },
                  reason: { type: 'string' },
                },
              },
            },
          },
        },
        responses: { '200': { description: 'Transaksi ditandai synced' } },
      },
    },
    '/api/sync/run': {
      post: {
        tags: ['Sync'],
        summary: 'Jalankan sinkron manual (khusus pengawas_fuel / admin)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  mode: { type: 'string', enum: ['all', 'ia', 'ri', 'stock'], default: 'all' },
                },
              },
            },
          },
        },
        responses: { '200': { description: 'Ringkasan sinkronisasi' } },
      },
    },
    '/api/accurate/test': {
      post: {
        tags: ['Accurate'],
        summary: 'Tes koneksi Accurate Online (khusus admin)',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Koneksi berhasil dan contoh gudang' } },
      },
    },
    '/api/accurate/refs': {
      get: {
        tags: ['Accurate'],
        summary: 'Daftar department & warehouse Accurate (khusus admin)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'refresh', in: 'query', schema: { type: 'string', enum: ['0', '1'] } },
        ],
        responses: { '200': { description: 'Referensi dari cache atau Accurate' } },
      },
    },
    '/api/accurate/preview-ia': {
      post: {
        tags: ['Accurate'],
        summary: 'Preview payload Item Adjustment Accurate (khusus admin)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  code: { type: 'string' },
                  unit_code: { type: 'string' },
                  accurate_dept: { type: 'string' },
                  accurate_warehouse: { type: 'string' },
                  liter: { type: 'number' },
                  hm: { type: 'integer' },
                  filled_at: { type: 'string', format: 'date-time' },
                },
              },
            },
          },
        },
        responses: { '200': { description: 'Payload Item Adjustment' } },
      },
    },
    '/api/accurate/preview-ri': {
      post: {
        tags: ['Accurate'],
        summary: 'Preview hasil baca Receive Item Accurate (khusus admin)',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Contoh baris SOLAR dari Receive Item' } },
      },
    },
    '/api/admin/users': {
      get: {
        tags: ['Admin Users'],
        summary: 'Daftar pengguna FMA (khusus admin)',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Daftar profil pengguna' } },
      },
      post: {
        tags: ['Admin Users'],
        summary: 'Buat akun pengguna FMA baru (khusus admin)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['username', 'name', 'role', 'password'],
                properties: {
                  username: { type: 'string' },
                  name: { type: 'string' },
                  role: { type: 'string', enum: ['fuelman', 'pengawas_produksi', 'pengawas_hrga', 'pengawas_fuel', 'admin'] },
                  password: { type: 'string', minLength: 6 },
                  is_active: { type: 'boolean', default: true },
                  default_warehouse_id: { type: ['string', 'null'], format: 'uuid' },
                },
              },
            },
          },
        },
        responses: { '201': { description: 'Akun dibuat' } },
      },
    },
    '/api/admin/users/{id}': {
      patch: {
        tags: ['Admin Users'],
        summary: 'Perbarui profil atau reset PIN/password pengguna (khusus admin)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  role: { type: 'string', enum: ['fuelman', 'pengawas_produksi', 'pengawas_hrga', 'pengawas_fuel', 'admin'] },
                  password: { type: 'string', minLength: 6 },
                  is_active: { type: 'boolean' },
                  default_warehouse_id: { type: ['string', 'null'], format: 'uuid' },
                },
              },
            },
          },
        },
        responses: { '200': { description: 'Akun diperbarui' } },
      },
    },
    '/api/admin/units': {
      get: {
        tags: ['Admin Master Data'],
        summary: 'Daftar seluruh unit alat berat (khusus admin)',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Daftar unit' } },
      },
      post: {
        tags: ['Admin Master Data'],
        summary: 'Tambah unit alat berat baru (khusus admin)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['code', 'kind', 'display_group'],
                properties: {
                  code: { type: 'string' },
                  kind: { type: 'string' },
                  display_group: { type: 'string', enum: ['EXCA', 'DOZER', 'DT', 'SUPPORT'] },
                  accurate_dept: { type: 'string' },
                  tank_capacity: { type: 'number', minimum: 0 },
                  min_lph: { type: 'number', minimum: 0 },
                  max_lph: { type: 'number', minimum: 0 },
                  initial_hm: { type: 'integer', minimum: 0 },
                  is_active: { type: 'boolean', default: true },
                },
              },
            },
          },
        },
        responses: { '201': { description: 'Unit ditambahkan' } },
      },
    },
    '/api/admin/units/{id}': {
      patch: {
        tags: ['Admin Master Data'],
        summary: 'Perbarui unit alat berat (khusus admin)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  code: { type: 'string' },
                  kind: { type: 'string' },
                  display_group: { type: 'string', enum: ['EXCA', 'DOZER', 'DT', 'SUPPORT'] },
                  accurate_dept: { type: 'string' },
                  tank_capacity: { type: 'number' },
                  min_lph: { type: 'number' },
                  max_lph: { type: 'number' },
                  initial_hm: { type: 'integer' },
                  is_active: { type: 'boolean' },
                },
              },
            },
          },
        },
        responses: { '200': { description: 'Unit diperbarui' } },
      },
    },
    '/api/admin/warehouses': {
      get: {
        tags: ['Admin Master Data'],
        summary: 'Daftar seluruh gudang / fuel truck (khusus admin)',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Daftar gudang' } },
      },
      post: {
        tags: ['Admin Master Data'],
        summary: 'Tambah gudang / fuel truck baru (khusus admin)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['code', 'name', 'kind'],
                properties: {
                  code: { type: 'string' },
                  name: { type: 'string' },
                  kind: { type: 'string', enum: ['tangki_utama', 'fuel_truck'] },
                  accurate_warehouse: { type: 'string' },
                  capacity: { type: 'number', minimum: 0 },
                  opening_balance: { type: 'number', minimum: 0 },
                  is_active: { type: 'boolean', default: true },
                },
              },
            },
          },
        },
        responses: { '201': { description: 'Gudang ditambahkan' } },
      },
    },
    '/api/admin/warehouses/{id}': {
      patch: {
        tags: ['Admin Master Data'],
        summary: 'Perbarui gudang / fuel truck (khusus admin)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  code: { type: 'string' },
                  name: { type: 'string' },
                  kind: { type: 'string', enum: ['tangki_utama', 'fuel_truck'] },
                  accurate_warehouse: { type: 'string' },
                  capacity: { type: 'number' },
                  opening_balance: { type: 'number' },
                  is_active: { type: 'boolean' },
                },
              },
            },
          },
        },
        responses: { '200': { description: 'Gudang diperbarui' } },
      },
    },
    '/api/admin/settings': {
      get: {
        tags: ['Admin Master Data'],
        summary: 'Baca pengaturan aplikasi & Accurate (khusus admin)',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Pengaturan aplikasi' } },
      },
      patch: {
        tags: ['Admin Master Data'],
        summary: 'Perbarui pengaturan aplikasi & Accurate (khusus admin)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  site_code: { type: 'string' },
                  item_no: { type: 'string' },
                  adjustment_account_no: { type: 'string' },
                  branch_name: { type: 'string' },
                  project_no: { type: 'string' },
                  description_template: { type: 'string' },
                  detail_notes_template: { type: 'string' },
                  ia_number_prefix: { type: 'string' },
                  hm_tolerance: { type: 'number', minimum: 0.1 },
                  sync_enabled: { type: 'boolean' },
                  ri_start_date: { type: 'string', format: 'date' },
                },
              },
            },
          },
        },
        responses: { '200': { description: 'Pengaturan diperbarui' } },
      },
    },
    '/api/receipts': {
      get: {
        tags: ['Refs & Overview'],
        summary: 'Daftar Receive Item (BBM masuk) terbaru dari Accurate (khusus pengawas_fuel & admin)',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Maksimal 100 baris terbaru fma.fuel_receipts',
          },
          '403': { description: 'Ditolak untuk peran lapangan' },
        },
      },
    },
    '/api/admin/sync-logs': {
      get: {
        tags: ['Admin Master Data'],
        summary: 'Daftar 50 log sinkronisasi Accurate terbaru (khusus admin)',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Log sinkronisasi terbaru dari fma.sync_log',
          },
          '403': { description: 'Hanya untuk admin' },
        },
      },
    },
    '/api/accurate/import-readonly': {
      post: {
        tags: ['Accurate'],
        summary: 'Tarik referensi, stok gudang, RI, dan riwayat Item Adjustment solar secara read-only (khusus admin)',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Ringkasan data yang ditarik dari Accurate' },
          '403': { description: 'Hanya untuk admin' },
        },
      },
    },
  },
};
