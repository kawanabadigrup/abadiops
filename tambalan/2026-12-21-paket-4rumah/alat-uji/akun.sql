do $$ declare s text; h text[]; o jsonb; n int; r record; begin
 foreach s in array array['kmb','sum','kmb_projek','kmbbupr'] loop
  for r in select * from (values ('Config_Mechanics','config_mechanics', jsonb_build_object('mechanic_id','UJI-L2','mechanic_name','Uji L2','email','uclaudel2@x.id','role','superintendent','is_active',true)),
                                 ('ApiTokens','api_tokens', jsonb_build_object('token', s||'-ujilokal','mechanic_id','UJI-L2','email','uclaudel2@x.id','is_active',true))) v(sheet,tabel,o) loop
   execute format('select headers from %I.cermin_header where sheet=$1', s) into h using r.sheet;
   execute format('select coalesce(max(baris),1)+1 from %I.%I', s, r.tabel) into n;
   execute format('insert into %I.%I(baris,nilai,data) select $1, jsonb_agg(coalesce($2->x,''""'') order by i), jsonb_object_agg(x, coalesce($2->x,''""'')) from unnest($3) with ordinality u(x,i)', s, r.tabel) using n, r.o, h;
  end loop; end loop; end $$;
