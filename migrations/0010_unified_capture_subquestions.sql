-- 0010: 统一拍照录题与大题多小问识别
-- 1) paper_imports 支持拆小问开关与上传页可选默认错因/卡点预填
-- 2) paper_candidates 支持大题归属、小问编号、一句话摘要与共享大题完整裁切图

ALTER TABLE paper_imports ADD COLUMN split_subquestions INTEGER NOT NULL DEFAULT 1;
ALTER TABLE paper_imports ADD COLUMN default_error_causes TEXT NOT NULL DEFAULT '[]';
ALTER TABLE paper_imports ADD COLUMN default_error_note TEXT NOT NULL DEFAULT '';

ALTER TABLE paper_candidates ADD COLUMN parent_label TEXT NOT NULL DEFAULT '';
ALTER TABLE paper_candidates ADD COLUMN sub_label TEXT NOT NULL DEFAULT '';
ALTER TABLE paper_candidates ADD COLUMN preview_stem TEXT NOT NULL DEFAULT '';
ALTER TABLE paper_candidates ADD COLUMN parent_crop_r2_key TEXT;
