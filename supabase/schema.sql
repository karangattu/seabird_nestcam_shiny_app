CREATE TABLE IF NOT EXISTS public.cameras (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT UNIQUE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.site_locations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT UNIQUE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.species (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    species_code TEXT UNIQUE NOT NULL,
    common_name TEXT NOT NULL,
    scientific_name TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.behaviors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT UNIQUE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.age (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    age TEXT NOT NULL,
    code TEXT UNIQUE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.banded (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    banded TEXT UNIQUE NOT NULL,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.quality (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quality TEXT UNIQUE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.team_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT UNIQUE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    label TEXT UNIQUE NOT NULL,
    species TEXT NOT NULL,
    age TEXT NOT NULL,
    behavior TEXT NOT NULL,
    banded TEXT NOT NULL,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.annotations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    start_filename TEXT NOT NULL,
    end_filename TEXT NOT NULL,
    camera_location TEXT NOT NULL,
    camera_unit TEXT NOT NULL,
    retrieval_date TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT '',
    species TEXT NOT NULL DEFAULT '',
    age TEXT NOT NULL DEFAULT '',
    banded TEXT NOT NULL DEFAULT '',
    behavior TEXT NOT NULL DEFAULT '',
    quality TEXT,
    sequence_start_time TEXT,
    sequence_end_time TEXT,
    is_single_image TEXT NOT NULL,
    reviewer_name TEXT NOT NULL,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_annotations_created_id ON public.annotations (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_annotations_camera_unit_created_id ON public.annotations (camera_unit, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_annotations_camera_location_created_id ON public.annotations (camera_location, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_annotations_category_created_id ON public.annotations (category, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_annotations_date_created_id ON public.annotations (retrieval_date, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    table_name TEXT NOT NULL,
    action TEXT NOT NULL,
    record_id TEXT,
    user_name TEXT NOT NULL,
    old_data JSONB,
    new_data JSONB,
    summary TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_table_name ON public.audit_logs (table_name);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_name ON public.audit_logs (user_name);

ALTER TABLE public.cameras ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read" ON public.cameras;
DROP POLICY IF EXISTS "Allow public insert" ON public.cameras;
DROP POLICY IF EXISTS "Allow public update" ON public.cameras;
DROP POLICY IF EXISTS "Allow public delete" ON public.cameras;
CREATE POLICY "Allow public read" ON public.cameras FOR SELECT USING (true);
CREATE POLICY "Allow public insert" ON public.cameras FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow public update" ON public.cameras FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Allow public delete" ON public.cameras FOR DELETE USING (true);

ALTER TABLE public.site_locations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read" ON public.site_locations;
DROP POLICY IF EXISTS "Allow public insert" ON public.site_locations;
DROP POLICY IF EXISTS "Allow public update" ON public.site_locations;
DROP POLICY IF EXISTS "Allow public delete" ON public.site_locations;
CREATE POLICY "Allow public read" ON public.site_locations FOR SELECT USING (true);
CREATE POLICY "Allow public insert" ON public.site_locations FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow public update" ON public.site_locations FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Allow public delete" ON public.site_locations FOR DELETE USING (true);

ALTER TABLE public.species ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read" ON public.species;
DROP POLICY IF EXISTS "Allow public insert" ON public.species;
DROP POLICY IF EXISTS "Allow public update" ON public.species;
DROP POLICY IF EXISTS "Allow public delete" ON public.species;
CREATE POLICY "Allow public read" ON public.species FOR SELECT USING (true);
CREATE POLICY "Allow public insert" ON public.species FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow public update" ON public.species FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Allow public delete" ON public.species FOR DELETE USING (true);

ALTER TABLE public.behaviors ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read" ON public.behaviors;
DROP POLICY IF EXISTS "Allow public insert" ON public.behaviors;
DROP POLICY IF EXISTS "Allow public update" ON public.behaviors;
DROP POLICY IF EXISTS "Allow public delete" ON public.behaviors;
CREATE POLICY "Allow public read" ON public.behaviors FOR SELECT USING (true);
CREATE POLICY "Allow public insert" ON public.behaviors FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow public update" ON public.behaviors FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Allow public delete" ON public.behaviors FOR DELETE USING (true);

ALTER TABLE public.age ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read" ON public.age;
DROP POLICY IF EXISTS "Allow public insert" ON public.age;
DROP POLICY IF EXISTS "Allow public update" ON public.age;
DROP POLICY IF EXISTS "Allow public delete" ON public.age;
CREATE POLICY "Allow public read" ON public.age FOR SELECT USING (true);
CREATE POLICY "Allow public insert" ON public.age FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow public update" ON public.age FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Allow public delete" ON public.age FOR DELETE USING (true);

ALTER TABLE public.banded ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read" ON public.banded;
DROP POLICY IF EXISTS "Allow public insert" ON public.banded;
DROP POLICY IF EXISTS "Allow public update" ON public.banded;
DROP POLICY IF EXISTS "Allow public delete" ON public.banded;
CREATE POLICY "Allow public read" ON public.banded FOR SELECT USING (true);
CREATE POLICY "Allow public insert" ON public.banded FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow public update" ON public.banded FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Allow public delete" ON public.banded FOR DELETE USING (true);

ALTER TABLE public.quality ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read" ON public.quality;
DROP POLICY IF EXISTS "Allow public insert" ON public.quality;
DROP POLICY IF EXISTS "Allow public update" ON public.quality;
DROP POLICY IF EXISTS "Allow public delete" ON public.quality;
CREATE POLICY "Allow public read" ON public.quality FOR SELECT USING (true);
CREATE POLICY "Allow public insert" ON public.quality FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow public update" ON public.quality FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Allow public delete" ON public.quality FOR DELETE USING (true);

ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read" ON public.team_members;
DROP POLICY IF EXISTS "Allow public insert" ON public.team_members;
DROP POLICY IF EXISTS "Allow public update" ON public.team_members;
DROP POLICY IF EXISTS "Allow public delete" ON public.team_members;
CREATE POLICY "Allow public read" ON public.team_members FOR SELECT USING (true);
CREATE POLICY "Allow public insert" ON public.team_members FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow public update" ON public.team_members FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Allow public delete" ON public.team_members FOR DELETE USING (true);

ALTER TABLE public.templates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read" ON public.templates;
DROP POLICY IF EXISTS "Allow public insert" ON public.templates;
DROP POLICY IF EXISTS "Allow public update" ON public.templates;
DROP POLICY IF EXISTS "Allow public delete" ON public.templates;
CREATE POLICY "Allow public read" ON public.templates FOR SELECT USING (true);
CREATE POLICY "Allow public insert" ON public.templates FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow public update" ON public.templates FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Allow public delete" ON public.templates FOR DELETE USING (true);

ALTER TABLE public.annotations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read" ON public.annotations;
DROP POLICY IF EXISTS "Allow public insert" ON public.annotations;
DROP POLICY IF EXISTS "Allow public update" ON public.annotations;
DROP POLICY IF EXISTS "Allow public delete" ON public.annotations;
CREATE POLICY "Allow public read" ON public.annotations FOR SELECT USING (true);
CREATE POLICY "Allow public insert" ON public.annotations FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow public update" ON public.annotations FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Allow public delete" ON public.annotations FOR DELETE USING (true);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read" ON public.audit_logs;
DROP POLICY IF EXISTS "Allow public insert" ON public.audit_logs;
CREATE POLICY "Allow public read" ON public.audit_logs FOR SELECT USING (true);
CREATE POLICY "Allow public insert" ON public.audit_logs FOR INSERT WITH CHECK (true);

INSERT INTO public.cameras (name) VALUES
('KDOFAW015'),
('LEH003'),
('KDOFAW033'),
('NU001'),
('WPS03'),
('KDOFAW031'),
('WPS02'),
('LEH002'),
('LEH004'),
('LEH006'),
('LEH007'),
('LEH008'),
('LEH009'),
('LEH010'),
('IC04'),
('IC05'),
('IC06'),
('IC08'),
('KDOFAW002'),
('KDOFAW003'),
('KDOFAW005'),
('KDOFAW006'),
('KDOFAW007'),
('KDOFAW008'),
('KDOFAW009'),
('KDOFAW010'),
('KDOFAW011'),
('KDOFAW012'),
('KDOFAW013'),
('KDOFAW016'),
('KDOFAW018'),
('KDOFAW035'),
('KDOFAW019'),
('KDOFAW020'),
('KDOFAW022'),
('KDOFAW023'),
('KDOFAW024'),
('KDOFAW026'),
('KDOFAW027'),
('KDOFAW028'),
('KDOFAW029'),
('KDOFAW030'),
('KDOFAW004'),
('KESRP169'),
('KESRP213'),
('KESRP214'),
('KESRP215'),
('KESRP216'),
('KESRP217'),
('KESRP218'),
('KESRP219'),
('KESRP220'),
('KESRP221'),
('KESRP222'),
('KESRP223'),
('KESRP224'),
('KESRP225'),
('KESRP226'),
('KESRP227'),
('KESRP228'),
('KESRP229'),
('KESRP230'),
('KESRP231'),
('KESRP232'),
('KESRP233'),
('KESRP234'),
('KESRP235'),
('KESRP236'),
('KESRP237'),
('KESRP238'),
('KESRP239'),
('KESRP240'),
('KESRP241'),
('KESRP243'),
('KESRP244'),
('KESRP245'),
('KESRP246'),
('KESRP247'),
('KESRP248'),
('KESRP249'),
('KESRP250'),
('KESRP251'),
('KESRP252'),
('KESRP253'),
('KESRP254'),
('KESRP242'),
('KESRP170'),
('KESRP171'),
('KESRP172'),
('KESRP173'),
('KESRP174'),
('KESRP175'),
('KESRP176'),
('KESRP177'),
('KESRP178'),
('KESRP179'),
('KESRP180'),
('KESRP181'),
('KESRP182'),
('KESRP183'),
('KESRP184'),
('KESRP185'),
('KESRP186'),
('KESRP187'),
('KESRP188'),
('KESRP189'),
('KESRP190'),
('KESRP191'),
('KESRP192'),
('KESRP193'),
('KESRP194'),
('KESRP195'),
('KESRP196'),
('KESRP197'),
('KESRP198'),
('KESRP199'),
('KESRP200'),
('KESRP201'),
('KESRP202'),
('KESRP203'),
('KESRP204'),
('KESRP205'),
('KESRP206'),
('KESRP207'),
('KESRP208'),
('KESRP209'),
('KESRP210'),
('KESRP211'),
('KESRP212'),
('KESRP035'),
('Kesrp020'),
('.'),
('KESRP167'),
('KESRP118'),
('CUCH01'),
('CUCH02'),
('CUCH03'),
('CUCH04'),
('CUCH05'),
('IC09'),
('KCell01'),
('KESRP074'),
('KESRP075'),
('KESRP076'),
('KESRP077'),
('KESRP078'),
('KESRP079'),
('KESRP080'),
('KESRP081'),
('KESRP082'),
('KESRP083'),
('KESRP084'),
('KESRP085'),
('KESRP086'),
('KESRP087'),
('KESRP088'),
('KESRP089'),
('KESRP090'),
('KESRP091'),
('KESRP092'),
('KESRP093'),
('KESRP094'),
('KESRP095'),
('KESRP096'),
('KESRP097'),
('KESRP098'),
('KESRP099'),
('KESRP100'),
('KESRP101'),
('KESRP102'),
('KESRP103'),
('KESRP104'),
('KESRP105'),
('KESRP106'),
('KESRP107'),
('KESRP108'),
('KESRP109'),
('KESRP110'),
('KESRP111'),
('KESRP112'),
('KESRP113'),
('KESRP114'),
('KESRP115'),
('KESRP116'),
('KESRP117'),
('KESRP119'),
('KESRP120'),
('KESRP121'),
('KESRP122'),
('KESRP123'),
('KESRP124'),
('KESRP125'),
('KESRP126'),
('KESRP127'),
('KESRP128'),
('KESRP129'),
('KESRP130'),
('KESRP131'),
('KESRP132'),
('KESRP133'),
('KESRP134'),
('KESRP135'),
('KESRP136'),
('KESRP137'),
('KESRP138'),
('KESRP139'),
('KESRP140'),
('KESRP141'),
('KESRP142'),
('KESRP143'),
('KESRP144'),
('KESRP145'),
('KESRP146'),
('KESRP147'),
('KESRP148'),
('KESRP149'),
('KESRP150'),
('KESRP151'),
('KESRP152'),
('KESRP153'),
('KESRP154'),
('KESRP155'),
('KESRP156'),
('KESRP157'),
('KESRP158'),
('KESRP159'),
('KESRP160'),
('KESRP161'),
('KESRP162'),
('KESRP163'),
('KESRP164'),
('KESRP165'),
('KESRP166'),
('EP04'),
('EP03'),
('EP02'),
('EP01'),
('EP05'),
('EP06'),
('EP07'),
('EP08'),
('EP09'),
('EP10'),
('OfficeAdd'),
('KDOFAW034'),
('KDOFAW017'),
('LEH005'),
('LEH011'),
('LEH012'),
('KDOFAW001'),
('KESRP073'),
('KESRP072'),
('KESRP071'),
('KESRP070'),
('KESRP069'),
('KESRP068'),
('KESRP067'),
('KESRP066'),
('KESRP065'),
('KESRP064'),
('KESRP063'),
('KESRP062'),
('KESRP061'),
('KESRP060'),
('KESRP059'),
('KESRP058'),
('KESRP057'),
('KESRP056'),
('KESRP055'),
('KESRP054'),
('KESRP053'),
('KESRP052'),
('KESRP051'),
('KESRP050'),
('KESRP049'),
('KESRP048'),
('KESRP047'),
('KESRP046'),
('KESRP045'),
('KESRP044'),
('KESRP043'),
('KESRP042'),
('KESRP041'),
('KESRP040'),
('KESRP039'),
('KESRP038'),
('KESRP037'),
('KESRP036'),
('Solar10'),
('Solar09'),
('Solar08'),
('Solar07'),
('Solar06'),
('Solar05'),
('Solar04'),
('Solar03'),
('Solar02'),
('Solar01'),
('KESRP034'),
('KESRP033'),
('KESRP032'),
('KESRP031'),
('KESRP030'),
('KESRP029'),
('KESRP028'),
('KESRP027'),
('KESRP026'),
('KESRP025'),
('KESRP024'),
('KESRP023'),
('KESRP022'),
('KESRP021'),
('KESRP020'),
('KESRP019'),
('KESRP018'),
('KESRP017'),
('KESRP016'),
('KESRP015'),
('KESRP014'),
('KESRP013'),
('KESRP012'),
('KESRP011'),
('KESRP010'),
('KESRP009'),
('KESRP008'),
('KESRP007'),
('KESRP006'),
('KESRP005'),
('KESRP004'),
('KESRP003'),
('KESRP002'),
('KESRP001')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.site_locations (name) VALUES
('WAIA_TC_RED1884'),
('WAIA_TC_RED1856'),
('WAIA_TC_RED1834'),
('WAIA_TC_RED1833'),
('WAIA_TC_RED1830'),
('WAIA_TC_RED1828'),
('WAIA_TC_RED1769'),
('WAIA_TC_RED1758'),
('WAIA_TC_RED1754'),
('WAIA_TC_RED1748'),
('WAIA_TC_RED1682'),
('WAIA_TC_PRED_03'),
('WAIA_TC_PRED_02'),
('WAIA_TC_PRED_01'),
('WAIA_TC_NARS078'),
('WAIA_TC_NARS061'),
('WAIA_TC_NARS005'),
('WAIA_TC_NARS004'),
('WAIA_TC_NARS003'),
('WAIA_TC_NARS002'),
('WAIA_TC_CAT007'),
('WAIA_TC_CAT006'),
('WAIA_TC_CAT005'),
('WAIA_TC_CAT004'),
('WAIA_TC_CAT003'),
('WAIA_TC_CAT002'),
('WAIA_TC_CAT001'),
('SHIP_TC_CAT07'),
('SHIP_TC_CAT06'),
('SHIP_TC_CAT05'),
('SHIP_TC_CAT04'),
('SHIP_TC_CAT03'),
('SHIP_TC_CAT02'),
('SHIP_TC_CAT01'),
('RED1214 dont use'),
('POHK_CU_RED470'),
('POHA_TC_RED955'),
('POHA_TC_RED470'),
('POHA_TC_RED155'),
('POHA_TC_RED043'),
('POHA_TC_CUCH01'),
('POHA_CU_RED1721'),
('POHA_CU_RED150'),
('PIHE_TC_RED699'),
('PIHE_TC_RED1671'),
('PIHE_TC_RED100'),
('PIHE_TC_RED050'),
('PIHE_TC_RED049'),
('PIHE_TC_CUCH05'),
('PIHE_CU_RED699'),
('PIHE_CU_RED1671'),
('MOKU_WTSH'),
('MOKU_TC_WHI1079'),
('MOKU_TC_WHI1078'),
('MOKU_TC_WHI1022'),
('MOKU_TC_WHI1019'),
('MOKU_TC_WHI1016'),
('MOKU_TC_WHI1010'),
('MOKU_TC_WHI1007'),
('MOKU_TC_WHI1006'),
('MOKU_TC_WHI042(2)'),
('MOKU_TC_WHI042(1)'),
('MOKU_TC_SMOK029'),
('MOKU_TC_SMOK026'),
('MOKU_TC_SMOK023'),
('MOKU_TC_SMOK022'),
('MOKU_TC_SMOK017'),
('MOKU_TC_SMOK015'),
('MOKU_TC_SMOK013'),
('MOKU_TC_SMOK012'),
('MOKU_TC_SMOK010'),
('MOKU_TC_SMOK006'),
('MOKU_TC_SMOK005'),
('MOKU_TC_SMOK004'),
('MOKU_TC_SMOK003'),
('MOKU_TC_SMOK001'),
('MOKU_TC_SMOK_017'),
('MOKU_TC_SMOK_006'),
('MOKU_TC_BUPE_01'),
('MOKBANPSAS01'),
('MOAA_TC_RED1992'),
('MOAA_TC_RED1991'),
('MOAA_TC_RED1985'),
('MOAA_TC_RED1982'),
('MOAA_TC_RED1981'),
('MOAA_TC_RED1863'),
('MOAA_TC_RED1862'),
('MOAA_TC_RED1861'),
('MOAA_TC_RED1763'),
('MOAA_TC_RED1214'),
('MOAA_TC_RED1213'),
('MOAA_TC_RED1211'),
('MOAA_TC_RED1200'),
('MOAA_TC_RED1198'),
('MOAA_TC_RED1192'),
('MOAA_TC_RED1190'),
('MOAA_TC_RED1189'),
('MOAA_TC_RED1105'),
('MOAA_TC_RED1087'),
('MOAA_TC_RED1083'),
('MOAA_TC_RED1067'),
('MOAA_TC_RED1062'),
('MOAA_TC_PRED_04'),
('MOAA_TC_PRED_03'),
('MOAA_TC_PRED_02'),
('MOAA_TC_PRED_01'),
('MOAA_TC_NARS164'),
('MOAA_TC_NARS145'),
('MOAA_TC_NARS144'),
('MOAA_TC_NARS089'),
('MOAA_TC_NARS041'),
('MOAA_TC_NARS040'),
('MOAA_TC_NARS015'),
('MOAA_TC_NARS013'),
('MOAA_TC_NARS012'),
('MOAA_TC_MOAA_2025_015'),
('MOAA_TC_MOAA_2025_014'),
('MOAA_TC_CUCH02'),
('MOAA_TC_CAT007'),
('MOAA_TC_CAT006'),
('MOAA_TC_CAT005'),
('MOAA_TC_CAT004'),
('MOAA_TC_CAT002'),
('MOAA_CU_RED1087'),
('LUMA_TC_PRLA005'),
('LUMA_TC_PRLA003'),
('LUMA_TC_PRLA002'),
('LUMA_TC_PRLA001'),
('LUMA_TC_PRED03'),
('LUMA_TC_PRED_LZ'),
('LUMA_TC_PRED_02'),
('LUMA_TC_PRED_01'),
('LUMA_TC_LUMA_2025_01'),
('LUMA_TC_CAT003'),
('LUMA_TC_CAT002'),
('LUMA_TC_CAT001'),
('LEHPUR028'),
('LEHBIOSolar07'),
('LEH012'),
('LEH011'),
('LEH005'),
('LEH_TC_Tern_05'),
('LEH_TC_Tern_04'),
('LEH_TC_Tern_03'),
('LEH_TC_Tern_02'),
('LEH_TC_Tern_01'),
('LEH_TC_SLEH041'),
('LEH_TC_SLEH038'),
('LEH_TC_SLEH036'),
('LEH_TC_SLEH035'),
('LEH_TC_SLEH023'),
('LEH_TC_SLEH017'),
('LEH_TC_SLEH014'),
('LEH_TC_SLEH013'),
('LEH_TC_SLEH008'),
('LEH_TC_SLEH005'),
('LEH_TC_SLEH004'),
('LEH_TC_SLEH001'),
('LEH_TC_PUR529'),
('LEH_TC_PUR210'),
('LEH_TC_PUR058'),
('LEH_TC_LAAL_153'),
('LEH_TC_LAAL_137'),
('LEH_TC_LAAL_100'),
('LEH_TC_LAAL_010'),
('LEH_TC_BIOSEC_09'),
('LEH_TC_BIOSEC_08'),
('LEH_TC_BIOSEC_07'),
('LEH_TC_BIOSEC_06'),
('LEH_TC_BIOSEC_05'),
('LEH_TC_BIOSEC_04'),
('LEH_TC_BIOSEC_03'),
('LEH_TC_BIOSEC_02'),
('LEH_TC_BIOSEC_01'),
('LEH_TC_BFAL_136'),
('LEH_TC_BFAL_113'),
('LEH_TC_BFAL_052'),
('LEH_TC_BANP_03'),
('LEH_TC_BANP_02'),
('LEH_TC_BANP_01'),
('LEH_HTT3'),
('LAAU_TC_Pred_01'),
('KPNWR_TC_YEL01'),
('KPNWR_TC_WHI016'),
('KPNWR_TC_WHI009'),
('KPNWR_TC_WHI001'),
('KPNWR_TC_UNPE_KESRP58'),
('KPNWR_TC_concreteprospector_old dont use'),
('KPNWR_TC_concreteburrow'),
('KPNWR_TC_C14'),
('KESRP103'),
('KESRP071'),
('KESRP069'),
('KESRP068'),
('KESRP066'),
('KESRP065'),
('KESRP064'),
('KESRP063'),
('KESRP062'),
('KESRP061'),
('KESRP060'),
('KESRP059'),
('KESRP057'),
('KESRP056'),
('KESRP055'),
('KESRP054'),
('KESRP053'),
('KESRP052'),
('KESRP051'),
('KESRP050'),
('KESRP049'),
('KESRP048'),
('KESRP047'),
('KESRP046'),
('KESRP045'),
('KESRP044'),
('KESRP043'),
('KESRP042'),
('KESRP040'),
('KESRP037'),
('KESRP036'),
('KESRP032'),
('KESRP026'),
('KESRP023'),
('KESRP020'),
('KESRP009'),
('KESRP008'),
('KDOFAW027'),
('KDOFAW017'),
('KDOFAW001'),
('IC08'),
('HNKP_TC_RED871'),
('HNKP_TC_RED824'),
('HNKP_TC_RED808'),
('HNKP_TC_RED722'),
('HNKP_TC_RED698'),
('HNKP_TC_RED541'),
('HNKP_TC_RED476'),
('HNKP_TC_RED376'),
('HNKP_TC_RED1539'),
('HNKP_TC_CUCH03'),
('HNKP_CU_RED808'),
('HNKP_CU_RED376'),
('HNKO_TC_RED715'),
('HNKO_TC_RED547'),
('HNKO_TC_RED394'),
('HNKO_TC_CUCH04'),
('EHNK_TC_PRED_04'),
('EHNK_TC_PRED_03'),
('EHNK_TC_PRED_02'),
('EHNK_TC_PRED_01'),
('EHNK_TC_NARS071'),
('EHNK_TC_NARS068'),
('EHNK_TC_NARS066'),
('EHNK_TC_NARS056'),
('EHNK_TC_NARS055'),
('EHNK_TC_NARS054'),
('EHNK_TC_NARS053'),
('EHNK_TC_NARS036'),
('EHNK_TC_NARS035'),
('EHNK_TC_NARS032'),
('EHNK_TC_NARS031'),
('EHNK_TC_NARS029'),
('EHNK_TC_NARS018'),
('EHNK_TC_NARS011'),
('EHNK_TC_NARS010'),
('EHNK_TC_EHNK_2026_001'),
('EHNK_TC_EHNK_2025_011'),
('EHNK_TC_EHNK_2025_009'),
('EHNK_TC_EHNK_2025_002'),
('EHNK_TC_EHNK_2025_001'),
('BANPTC01'),
('ALEA_TC_RED1701'),
('ALEA_TC_RED1553'),
('ALEA_TC_RED1061'),
('ALEA_TC_PRED_05'),
('ALEA_TC_PRED_04'),
('ALEA_TC_PRED_03'),
('ALEA_TC_PRED_02'),
('ALEA_TC_PRED_01'),
('ALEA_TC_NARS042'),
('ALEA_TC_NARS030'),
('ALEA_TC_NARS_PRED_01'),
('ALEA_TC_FENCE'),
('ALEA_TC_CAT009'),
('ALEA_TC_CAT008'),
('ALEA_TC_CAT007'),
('ALEA_TC_CAT005_NARS'),
('ALEA_TC_CAT005'),
('ALEA_TC_CAT004_NARS'),
('ALEA_TC_CAT004'),
('ALEA_TC_CAT003'),
('ALEA_TC_CAT002'),
('ALEA_TC_CAT001'),
('ALEA_TC_ALEA_2024_001'),
('Ahukini Dog Trap 2'),
('Ahukini Dog Trap 1'),
('20261026_114729_KS_camera_location'),
('20260416_102357_KG_camera_location'),
('2025-08-29_202407_DS_cameraLocation'),
('2024-04-26_152425_DS_cameraLocation'),
('2023-07-05_152205_DS_cameraLocation_KESRP024'),
('2023-07-05_151805_DS_cameraLocation_KESRP067'),
('2023-07-05_151452_DS_cameraLocation_KESRP038'),
('2023-06-02_124851_DS_cameraLocation KESRP017'),
('2023-05-31_143420_DS_cameraLocation KESRP008'),
('20220706_145905_AR_tracking tunnel'),
('20220705_170811_JR_cameraLocation'),
('20220705_164433_AR_Security by Landing'),
('20220705_111449_AR_cameraLocation'),
('20220519_140747_JR_camera_location_LEH003_tunnel'),
('20220519_121048_JR_camera_location_KDOFAW015'),
('20211117_134759_JR_cam_Seedplot7'),
('20211117_115411_SD_camera_location-KDOFAW001'),
('20211117_105831_HR_camera_location'),
('20200720_164023_DW_camera_location_KDOFAW017'),
('20200720_141137_JR_camera_KDOFAW019'),
('20190813131216_WPS02_cam')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.team_members (name) VALUES
('maddy_hartshorn'),
('dilek_sahin'),
('violet_wu'),
('kylie_smith'),
('erin_leal'),
('spencer_poling')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.species (species_code, common_name, scientific_name, category) VALUES
('NESH', 'newells_shearwater', 'puffinus_newelli', 'seabird'),
('HAPE', 'hawaiian_petrel', 'pterodroma_sandwichensis', 'seabird'),
('UNPE', 'unknown_petrel', 'procellariidae', 'seabird'),
('WTSH', 'wedge_tailed_shearwater', 'ardenna_pacifica', 'seabird'),
('BFAL', 'black_footed_albatross', 'phoebastria_nigripes', 'seabird'),
('LAAL', 'laysan_albatross', 'phoebastria_immutabilis', 'seabird'),
('RFBO', 'red_footed_booby', 'sula_sula', 'seabird'),
('BRBO', 'brown_booby', 'sula_leucogaster', 'seabird'),
('COBO', 'cocos_booby', 'sula_brewsteri', 'seabird'),
('SOTE', 'sooty_tern', 'onychoprion_fuscatus', 'seabird'),
('BANP', 'band_rumped_storm_petrel', 'hydrobates_castro', 'seabird'),
('BUPE', 'bulwers_petrel', 'bulweria_bulwerii', 'seabird'),
('KOLE', 'kolea', 'pluvialis_fulva', 'native_bird'),
('BANO', 'barn_owl', 'tyto_alba', 'predator'),
('CAEG', 'cattle_egret', 'ardea_ibis', 'predator'),
('PUEO', 'pueo', 'asio_flammeus_sandwichensis', 'native_bird'),
('RTTR', 'red_tailed_tropicbird', 'phaethon_rubricauda', 'seabird'),
('WTTR', 'white_tailed_tropicbird', 'phaethon_lepturus', 'seabird'),
('PORA', 'polynesian_rat', 'rattus_exulans', 'predator'),
('UNRA', 'unknown_rat', 'rattus_sp', 'predator'),
('FECA', 'feral_cat', 'felis_catus', 'predator'),
('BLRA', 'black_rat', 'rattus_rattus', 'predator'),
('NORA', 'norwegian_rat', 'rattus_norvegicus', 'predator'),
('HOMO', 'house_mouse', 'mus_musculus', 'predator'),
('GOAT', 'goat (domestic)', 'capra_hircus', 'predator'),
('DEER', 'deer (columbian black-tailed)', 'odocoileus_hemionus', 'predator'),
('PIG', 'pig', 'sus_scrofa', 'predator'),
('DOG', 'dog', 'canis_familiaris', 'predator'),
('AKEK', 'akeke''e', 'loxops_caeruleirostris', 'native_bird'),
('AKIK', 'akikiki', 'oreomystis_bairdi', 'native_bird'),
('PUAI', 'puaiohi', 'myadestes_palmeri', 'native_bird'),
('IIWI', 'i''iwi', 'depranis_coccinea', 'native_bird'),
('APAP', 'apapane', 'himatione_sanguinea', 'native_bird'),
('ANIA', 'anianiau', 'magumma_parva', 'native_bird'),
('ELEP', 'elepaio', 'chasiempis_sclateri', 'native_bird'),
('AMAK', 'Kaua''i ''amakihi', 'chlorodrepanis_stejnegeri', 'native_bird')
ON CONFLICT (species_code) DO NOTHING;

INSERT INTO public.behaviors (name) VALUES
('sight'),
('pair'),
('ground_call'),
('in'),
('out'),
('fledgling'),
('emergence'),
('tidying'),
('egg'),
('fighting'),
('preening')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.age (age, code) VALUES
('after_hatch_year', 'AHY'),
('hatch_year', 'HY'),
('unknown', 'UNK')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.banded (banded, notes) VALUES
('yes', 'classify right or left'),
('no', NULL)
ON CONFLICT (banded) DO NOTHING;

INSERT INTO public.quality (quality) VALUES
('good_placement'),
('bad_placement'),
('start_good'),
('end_good'),
('start_bad'),
('end_bad'),
('malfunction'),
('constant_trigger'),
('no_flash')
ON CONFLICT (quality) DO NOTHING;

INSERT INTO public.templates (label, species, age, behavior, banded, notes) VALUES
('NESH - AHY - sight (banded: no)', 'NESH', 'AHY', 'sight', 'no', NULL),
('NESH - HY - sight (banded: no)', 'NESH', 'HY', 'sight', 'no', NULL),
('NESH - AHY - pair (banded: no)', 'NESH', 'AHY', 'pair', 'no', NULL),
('NESH - AHY - ground_call (banded: no)', 'NESH', 'AHY', 'ground_call', 'no', NULL),
('NESH - HY - ground_call (banded: no)', 'NESH', 'HY', 'ground_call', 'no', NULL),
('NESH - AHY - in (banded: no)', 'NESH', 'AHY', 'in', 'no', NULL),
('NESH - AHY - out (banded: no)', 'NESH', 'AHY', 'out', 'no', NULL),
('NESH - HY - fledgling (banded: no)', 'NESH', 'HY', 'fledgling', 'no', NULL),
('NESH - HY - emergence (banded: no)', 'NESH', 'HY', 'emergence', 'no', NULL),
('NESH - AHY - tidying (banded: no)', 'NESH', 'AHY', 'tidying', 'no', NULL),
('NESH - HY - tidying (banded: no)', 'NESH', 'HY', 'tidying', 'no', NULL),
('NESH - HY - egg (banded: no)', 'NESH', 'HY', 'egg', 'no', 'I''ve seen this with eggs getting pushed out but they are addled/abandoned or being predated, status category for alive or dead? Would be a lot of work to but alive on everything so maybe just a note for specific cases?'),
('HAPE - AHY - sight (banded: no)', 'HAPE', 'AHY', 'sight', 'no', NULL),
('HAPE - HY - sight (banded: no)', 'HAPE', 'HY', 'sight', 'no', NULL),
('HAPE - AHY - pair (banded: no)', 'HAPE', 'AHY', 'pair', 'no', NULL),
('HAPE - AHY - ground_call (banded: no)', 'HAPE', 'AHY', 'ground_call', 'no', NULL),
('HAPE - HY - ground_call (banded: no)', 'HAPE', 'HY', 'ground_call', 'no', NULL),
('HAPE - AHY - in (banded: no)', 'HAPE', 'AHY', 'in', 'no', NULL),
('HAPE - AHY - out (banded: no)', 'HAPE', 'AHY', 'out', 'no', NULL),
('HAPE - HY - fledgling (banded: no)', 'HAPE', 'HY', 'fledgling', 'no', NULL),
('HAPE - HY - emergence (banded: no)', 'HAPE', 'HY', 'emergence', 'no', NULL),
('HAPE - AHY - tidying (banded: no)', 'HAPE', 'AHY', 'tidying', 'no', NULL),
('HAPE - HY - tidying (banded: no)', 'HAPE', 'HY', 'tidying', 'no', NULL),
('HAPE - HY - egg (banded: no)', 'HAPE', 'HY', 'egg', 'no', 'I''ve seen this with eggs getting pushed out but they are addled/abandoned or being predated, status category for alive or dead? Would be a lot of work to but alive on everything so maybe just a note for specific cases?'),
('NESH - AHY - sight (banded: yes)', 'NESH', 'AHY', 'sight', 'yes', NULL),
('NESH - HY - sight (banded: yes)', 'NESH', 'HY', 'sight', 'yes', NULL),
('NESH - AHY - pair (banded: yes)', 'NESH', 'AHY', 'pair', 'yes', NULL),
('NESH - AHY - ground_call (banded: yes)', 'NESH', 'AHY', 'ground_call', 'yes', NULL),
('NESH - HY - ground_call (banded: yes)', 'NESH', 'HY', 'ground_call', 'yes', NULL),
('NESH - AHY - in (banded: yes)', 'NESH', 'AHY', 'in', 'yes', NULL),
('NESH - AHY - out (banded: yes)', 'NESH', 'AHY', 'out', 'yes', NULL),
('NESH - HY - fledgling (banded: yes)', 'NESH', 'HY', 'fledgling', 'yes', NULL),
('NESH - HY - emergence (banded: yes)', 'NESH', 'HY', 'emergence', 'yes', NULL),
('NESH - AHY - tidying (banded: yes)', 'NESH', 'AHY', 'tidying', 'yes', NULL),
('NESH - HY - tidying (banded: yes)', 'NESH', 'HY', 'tidying', 'yes', NULL),
('NESH - HY - egg (banded: yes)', 'NESH', 'HY', 'egg', 'yes', NULL),
('HAPE - AHY - sight (banded: yes)', 'HAPE', 'AHY', 'sight', 'yes', NULL),
('HAPE - HY - sight (banded: yes)', 'HAPE', 'HY', 'sight', 'yes', NULL),
('HAPE - AHY - pair (banded: yes)', 'HAPE', 'AHY', 'pair', 'yes', NULL),
('HAPE - AHY - ground_call (banded: yes)', 'HAPE', 'AHY', 'ground_call', 'yes', NULL),
('HAPE - HY - ground_call (banded: yes)', 'HAPE', 'HY', 'ground_call', 'yes', NULL),
('HAPE - AHY - in (banded: yes)', 'HAPE', 'AHY', 'in', 'yes', NULL),
('HAPE - AHY - out (banded: yes)', 'HAPE', 'AHY', 'out', 'yes', NULL),
('HAPE - HY - fledgling (banded: yes)', 'HAPE', 'HY', 'fledgling', 'yes', NULL),
('HAPE - HY - emergence (banded: yes)', 'HAPE', 'HY', 'emergence', 'yes', NULL),
('HAPE - AHY - tidying (banded: yes)', 'HAPE', 'AHY', 'tidying', 'yes', NULL),
('HAPE - HY - tidying (banded: yes)', 'HAPE', 'HY', 'tidying', 'yes', NULL)
ON CONFLICT (label) DO NOTHING;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') AND NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'cameras'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.cameras;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') AND NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'site_locations'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.site_locations;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') AND NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'species'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.species;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') AND NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'behaviors'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.behaviors;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') AND NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'age'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.age;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') AND NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'banded'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.banded;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') AND NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'quality'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.quality;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') AND NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'team_members'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.team_members;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') AND NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'templates'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.templates;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') AND NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'annotations'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.annotations;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') AND NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'audit_logs'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.audit_logs;
  END IF;
END $$;
-- One confirmed ordered list per retrieval. Only basenames are shared.
BEGIN;
CREATE TABLE IF NOT EXISTS public.review_inventories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  camera_location text NOT NULL,
  camera_unit text NOT NULL,
  retrieval_date text NOT NULL,
  filenames text[] NOT NULL CHECK (cardinality(filenames) > 0),
  reviewer_name text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (camera_location, camera_unit, retrieval_date)
);
CREATE TABLE IF NOT EXISTS public.review_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  camera_location text NOT NULL,
  camera_unit text NOT NULL,
  retrieval_date text NOT NULL,
  start_filename text NOT NULL,
  end_filename text NOT NULL,
  reviewer_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.review_decisions IS 'Explicit no-activity ranges, separate from observations.';
CREATE TABLE IF NOT EXISTS public.review_flags (
  id uuid PRIMARY KEY REFERENCES public.annotations(id) ON DELETE CASCADE,
  reviewer_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS annotations_batch_idx ON public.annotations (camera_location, camera_unit, retrieval_date, id);
CREATE INDEX IF NOT EXISTS decisions_batch_idx ON public.review_decisions (camera_location, camera_unit, retrieval_date, id);

-- Follow the existing trusted-team access model without changing existing policies.
DO $$
DECLARE target text;
BEGIN
  FOREACH target IN ARRAY ARRAY['review_inventories','review_decisions','review_flags'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', target);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', target);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON public.%I TO anon, authenticated', target);
    IF target <> 'review_inventories' THEN
      EXECUTE format('GRANT DELETE ON public.%I TO anon, authenticated', target);
    END IF;
    EXECUTE format('DROP POLICY IF EXISTS team_review ON public.%I', target);
    EXECUTE format('CREATE POLICY team_review ON public.%I FOR ALL TO anon, authenticated USING (true) WITH CHECK (true)', target);
    IF EXISTS (SELECT FROM pg_publication WHERE pubname='supabase_realtime')
       AND NOT EXISTS (SELECT FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename=target) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', target);
    END IF;
  END LOOP;
END $$;
COMMIT;
