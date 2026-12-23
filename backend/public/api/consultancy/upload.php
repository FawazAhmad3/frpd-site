<?php
require_once __DIR__ . '/../../../auth/api-helper.php';
$auth=initializeAuth();$user=requireAuthenticatedUser($auth);
if($_SERVER['REQUEST_METHOD']!=='POST')jsonResponse(['success'=>false,'message'=>'Method not allowed.'],405);
requireCsrfProtection();
if(($user['role']??'')!=='Super Administrator' && ($user['role']??'')!=='Administrator')jsonResponse(['success'=>false,'message'=>'You do not have permission to upload files.'],403);
if(empty($_FILES['file'])||$_FILES['file']['error']!==UPLOAD_ERR_OK)jsonResponse(['success'=>false,'message'=>'Choose a file to upload.'],422);
$f=$_FILES['file'];if($f['size']>10*1024*1024)jsonResponse(['success'=>false,'message'=>'Maximum file size is 10 MB.'],422);
$mime=(new finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name']);
$allowed=['image/jpeg'=>'jpg','image/png'=>'png','image/webp'=>'webp','application/pdf'=>'pdf'];
if(!isset($allowed[$mime]))jsonResponse(['success'=>false,'message'=>'Only JPG, PNG, WebP and PDF files are allowed.'],422);
$dir=__DIR__.'/../../uploads/consultancy';if(!is_dir($dir)&&!mkdir($dir,0755,true))jsonResponse(['success'=>false,'message'=>'Upload folder could not be created.'],500);
$name=bin2hex(random_bytes(18)).'.'.$allowed[$mime];if(!move_uploaded_file($f['tmp_name'],$dir.'/'.$name))jsonResponse(['success'=>false,'message'=>'File could not be saved.'],500);
$url='/api/consultancy/file.php?name='.rawurlencode($name);
jsonResponse(['success'=>true,'url'=>$url,'mime_type'=>$mime,'original_name'=>basename($f['name'])],201);
