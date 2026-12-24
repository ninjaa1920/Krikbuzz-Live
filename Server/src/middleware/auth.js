import jwt from "jsonwebtoken";
import {User} from "../models/User.js"
export async function requireAuth(req,res,next){
    const authHeader=req.headers.authorization||"";
    if(!authHeader.startsWith("Bearer")){
        return res.status(401).json({
            error:"Authentication required",
        });
    }
    const token=authHeader.slice(7).trim();
    if(!token){
        return res.status(401).json({
            error:"No token found",
        });
    }
    const secret = process.env.JWT_SECRET;
    if(!secret){
        return res.status(401).json({
            error:"seceret code not present in .env",
        });
    }
    let payload;
    try{
        payload=jwt.verify(token,secret); //if verifieys payload={sub:"ksbcdhskk"} like this//
    }catch{
        return res.status(401).json({
            error:"Invalid token",
        });
    }
    if(!payload?.sub){
        return res.status(401).json({
            error:"Invalid sub",
        });
    }
    try{
        const user=await User.findById(payload.sub).select("name email role");
        if(!user){
            return res.status(401).json({
                error:"User doesnt exist",
            });
        }
        req.user=user;
        return next();
    }catch(err){
        if(err.name=="CastError"){
            return res.status(401).json({
                error:"Invalid token",
            });
        }
        return next(err);
    }
}
export function requireAdmin(req,res,next){
    if(!req.user){
        return res.status(401).json({
            error:"AUthentication required",
        });
    }
    if(req.user.role!=="admin"){
        return res.status(403).json({
            error:"Admin acess required",
        });
    }
    return next();
}