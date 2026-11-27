-- 演示数据（仅本地测试）。明文测试密码见 seed/README.md。
INSERT OR IGNORE INTO users (id, username, password_hash) VALUES
  (1, 'xiaoming', 'pbkdf2$100000$uq3D1hD0Uv2XqfE69qUt8w==$YpVy2ZMn1lXRElrakl51T0xeIJXuOwtLCRgv0mOAaxo='),
  (2, 'xiaohong', 'pbkdf2$100000$VnKTJGWUsGbKuKGUehsNEw==$p84aNFJd00QZqC16+DqV3J8xLzpcRF9p2Gur3ptBy20=');

INSERT OR IGNORE INTO profiles (user_id, nickname, school, grade, class_name) VALUES
  (1, '小明', '示例中学', '高一', '3 班'),
  (2, '小红', '示例中学', '高一', '5 班');

INSERT OR IGNORE INTO knowledge_points (id, chapter, name) VALUES
  (1,  '对数运算',       '用换底公式消去连乘中的中间底数'),
  (2,  '幂函数',         '从图像对称性和正半轴单调性筛选整数指数'),
  (3,  '一元二次不等式', '把"两根分居 1 的两侧"转成二次函数在 1 处的符号条件'),
  (4,  '韦达定理',       '用韦达定理处理倒数和，并按"两不等实根"验参'),
  (5,  '集合',           '求含参区间的子集条件时，分别处理空集与非空集'),
  (6,  '集合',           '把三类计数翻译成三集合容斥等式'),
  (7,  '常用逻辑用语',   '分别检验两个方向的推出关系，用边界反例判断充分性、必要性'),
  (8,  '绝对值不等式',   '从绝对值和的最小值出发，写出含参不等式的解集'),
  (9,  '基本不等式',     '正变量、定积约束下求最小值，并验证等号能取到'),
  (10, '证明与反例',     '用一组满足全部前提的反例否定全称命题');
