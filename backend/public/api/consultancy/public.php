<?php
require_once __DIR__ . '/../../../app/config/database.php';
header('Content-Type: application/json; charset=utf-8');
try {
 $db=(new Database())->connect();
 $lang=(string)($_GET['lang']??'en');if(!in_array($lang,['en','ar','fr','de','zh'],true))$lang='en';
 $s=$db->prepare("SELECT p.id,p.slug,p.category,p.client_name,p.contract_value,p.currency,p.start_date,p.end_date,p.featured_image,p.public_report,p.display_order,COALESCE(t.title,(SELECT x.title FROM cms_consultancy_translations x WHERE x.project_id=p.id ORDER BY x.language_code LIMIT 1)) title,COALESCE(t.summary,'') summary,COALESCE(t.services,'') services,COALESCE(t.outcomes,'') outcomes FROM cms_consultancy_projects p LEFT JOIN cms_consultancy_translations t ON t.project_id=p.id AND t.language_code=:lang WHERE p.status IN ('published','active','completed') ORDER BY p.display_order,p.updated_at DESC");
 $s->execute(['lang'=>$lang]);echo json_encode(['success'=>true,'projects'=>$s->fetchAll()],JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES);
}catch(Throwable $e){http_response_code(500);echo json_encode(['success'=>false,'message'=>'Unable to load consultancy portfolio.']);}
