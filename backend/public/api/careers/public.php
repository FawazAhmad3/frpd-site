<?php
require_once __DIR__ . '/../../../app/config/database.php';
require_once __DIR__ . '/../../../auth/api-helper.php';
try {
  $db=(new Database())->connect();
  $lang=strtolower(trim((string)($_GET['language']??'en')));
  if(!in_array($lang,['en','ar','fr','de','zh'],true)) $lang='en';
  $s=$db->prepare("SELECT c.id,c.slug,c.opportunity_type,c.employment_type,c.department,c.location,c.deadline,c.positions,t.title,t.description
    FROM cms_careers c LEFT JOIN cms_career_translations t ON t.career_id=c.id AND t.language_code=:lang
    WHERE c.status='published' AND (c.deadline IS NULL OR c.deadline>=CURDATE()) ORDER BY c.created_at DESC,c.id DESC");
  $s->execute(['lang'=>$lang]); $rows=$s->fetchAll(PDO::FETCH_ASSOC);
  $fallback=$db->prepare("SELECT title,description FROM cms_career_translations WHERE career_id=:id ORDER BY CASE WHEN language_code='en' THEN 0 ELSE 1 END LIMIT 1");
  $items=[];
  foreach($rows as $r){
    if(trim((string)$r['title'])===''){ $fallback->execute(['id'=>(int)$r['id']]); $f=$fallback->fetch(PDO::FETCH_ASSOC); if(!$f) continue; $r['title']=$f['title']; $r['description']=$f['description']; }
    $items[]=['id'=>(int)$r['id'],'slug'=>$r['slug'],'opportunity_type'=>$r['opportunity_type'],'employment_type'=>$r['employment_type'],
      'department'=>$r['department'],'location'=>$r['location'],'deadline'=>$r['deadline'],'positions'=>$r['positions'],
      'title'=>$r['title'],'description'=>$r['description']];
  }
  jsonResponse(['success'=>true,'opportunities'=>$items]);
} catch(Throwable $e){ error_log('FRPD public careers feed: '.$e->getMessage()); jsonResponse(['success'=>false,'message'=>'Career opportunities are temporarily unavailable.'],500); }
