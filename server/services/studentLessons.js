// Every published feed and file lookup is limited to the student's grade AND
// current classroom teachers. Never accept classroom scope from the browser.
function createStudentLessonsService(client) {
 async function scope(authUid) {
  const result=await client.from('children').select('id,grade_level').eq('auth_uid',authUid).maybeSingle();
  if(result.error)throw result.error;
  if(!result.data)throw Object.assign(new Error('Hindi makita ang mag-aaral.'),{status:404});
  if(result.data.grade_level==null)return null;
  const links=await client.from('teacher_student_links').select('teacher_id').eq('student_id',result.data.id);
  if(links.error)throw links.error;
  return {grade:String(result.data.grade_level).trim(),teachers:[...new Set((links.data||[]).map(l=>l.teacher_id))]};
 }
 return {
  async list(authUid) {
   const allowed=await scope(authUid);if(!allowed?.grade||!allowed.teachers.length)return [];
   const result=await client.from('lessons').select('id,title,description,grade_level,file_name,created_at').eq('is_published',true).eq('grade_level',allowed.grade).in('teacher_id',allowed.teachers).order('created_at',{ascending:false});
   if(result.error)throw result.error;return result.data||[];
  },
  async find(authUid,id) {
   const allowed=await scope(authUid);if(!allowed?.grade||!allowed.teachers.length)return null;
   const result=await client.from('lessons').select('id,pdf_url,storage_bucket,storage_path,legacy_public_url').eq('id',id).eq('is_published',true).eq('grade_level',allowed.grade).in('teacher_id',allowed.teachers).maybeSingle();
   if(result.error)throw result.error;return result.data;
  }
 };
}
module.exports={createStudentLessonsService};
