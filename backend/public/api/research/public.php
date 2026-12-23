<?php
require_once __DIR__ . '/../../../auth/api-helper.php';
require_once __DIR__ . '/../../../app/config/database.php';
try{
 $db=(new Database())->connect();$lang=strtolower(trim((string)($_GET['language']??'en')));if(!in_array($lang,['en','ar','fr','de','zh'],true))$lang='en';
 $sql="SELECT p.id,p.slug,p.category,p.project_status,p.funding_agency,p.principal_investigator,p.start_date,p.end_date,p.featured_image_url,p.report_url,t.title,t.summary,t.objectives,t.outcomes
 FROM cms_research_projects p LEFT JOIN cms_research_project_translations t ON t.project_id=p.id AND t.language_code=:lang
 WHERE p.status='published' ORDER BY p.display_order ASC,p.start_date DESC,p.id DESC";
 $s=$db->prepare($sql);$s->execute(['lang'=>$lang]);$rows=$s->fetchAll(PDO::FETCH_ASSOC);
 $fallback=$db->prepare("SELECT title,summary,objectives,outcomes FROM cms_research_project_translations WHERE project_id=:id ORDER BY CASE WHEN language_code='en' THEN 0 ELSE 1 END LIMIT 1");
 $projects=[];
 foreach($rows as $r){if(trim((string)$r['title'])===''){$fallback->execute(['id'=>(int)$r['id']]);$f=$fallback->fetch(PDO::FETCH_ASSOC);if(!$f)continue;$r=array_merge($r,$f);}
  $projects[]=['id'=>'cms-research-'.(int)$r['id'],'slug'=>$r['slug'],'category'=>$r['category']?:'Research Project','type'=>ucfirst(str_replace('_',' ',$r['project_status'])),'title'=>$r['title'],'image'=>$r['featured_image_url']?:'/assets/images/hero_research.png','articleTitle'=>$r['title'],'date'=>$r['start_date']?:'','team'=>$r['principal_investigator']?:'FRPD Research Team','details'=>$r['summary']?:'','objectives'=>$r['objectives']?:'','outcomes'=>$r['outcomes']?:'','previewUrl'=>'','downloadUrl'=>$r['report_url']?:'','fundingAgency'=>$r['funding_agency']?:'','endDate'=>$r['end_date']?:''];
 }
 jsonResponse(['success'=>true,'projects'=>$projects]);
}catch(Throwable $e){error_log('FRPD public research feed: '.$e->getMessage());jsonResponse(['success'=>false,'message'=>'Research projects are temporarily unavailable.'],500);}
