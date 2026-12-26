const jwt=require('jsonwebtoken');
const {pool}=require('./database');
function attachSocket(io){
 io.use(async(socket,next)=>{try{const token=socket.handshake.auth?.token;if(!token) return next(new Error('Authentication required'));const decoded=jwt.verify(token,process.env.JWT_ACCESS_SECRET);if(decoded.type!=='access'||!decoded.sub) return next(new Error('Invalid access token'));if(decoded.aud==='mandiva-admin'){const[rows]=await pool.execute('SELECT id,is_active FROM admin_users WHERE id=?',[decoded.sub]);if(!rows[0]||!rows[0].is_active)return next(new Error('Admin account unavailable'));socket.user={type:'admin',id:String(decoded.sub)};}else if(decoded.aud==='mandiva-customer'){const[rows]=await pool.execute('SELECT id,is_active FROM customers WHERE id=?',[decoded.sub]);if(!rows[0]||!rows[0].is_active)return next(new Error('Customer account unavailable'));socket.user={type:'customer',id:String(decoded.sub)};}else return next(new Error('Invalid token audience'));next();}catch(_){next(new Error('Invalid or expired access token'));}});
 io.on('connection',(socket)=>{socket.join(`${socket.user.type}:${socket.user.id}`);if(socket.user.type==='admin')socket.join('admins');});
}
module.exports={attachSocket};
