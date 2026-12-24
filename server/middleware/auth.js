// Importing required modules
const jwt = require("jsonwebtoken");
const dotenv = require("dotenv");
const mongoose = require("mongoose");
const User = require("../models/User");
const Course = require("../models/Course");
const Section = require("../models/Section");
const { DEMO_EMAIL } = require("../utils/demoAccount");
// Configuring dotenv to load environment variables from .env file
dotenv.config();

// This function is used as middleware to authenticate user requests
exports.auth = async (req, res, next) => {
	try {
		// Extracting JWT from request cookies, body or header
		const token =
			req.cookies.token ||
			req.body.token ||
			req.header("Authorization").replace("Bearer ", "");

		// If JWT is missing, return 401 Unauthorized response
		if (!token) {
			return res.status(401).json({ success: false, message: `Token Missing` });
		}

		try {
			// Verifying the JWT using the secret key stored in environment variables
			const decode = await jwt.verify(token, process.env.JWT_SECRET);
			// Storing the decoded JWT payload in the request object for further use
			req.user = decode;
		} catch (error) {
			// If JWT verification fails, return 401 Unauthorized response
			return res
				.status(401)
				.json({ success: false, message: "token is invalid" });
		}

		// If JWT is valid, move on to the next middleware or request handler
		next();
	} catch (error) {
		// If there is an error during the authentication process, return 401 Unauthorized response
		return res.status(401).json({
			success: false,
			message: `Something Went Wrong While Validating the Token`,
		});
	}
};

// These values go straight into database lookups, so they must be plain text.
// A query object like {"$ne": null} would match other people's accounts.
exports.requireText = (...fields) => (req, res, next) => {
	const bad = fields.find((f) => typeof req.body[f] !== "string" || !req.body[f]);
	if (bad) {
		return res
			.status(400)
			.json({ success: false, message: `Missing or invalid ${bad}` });
	}
	next();
};

// The demo account is shared, so one visitor must not be able to change it,
// lock others out, or post in public. Put this after auth where there is one.
exports.notDemo = (req, res, next) => {
	if ((req.user?.email ?? req.body.email) === DEMO_EMAIL) {
		return res.status(403).json({
			success: false,
			message: "The demo account can't do this. Create your own account to try it.",
		});
	}
	next();
};
exports.isStudent = async (req, res, next) => {
	try {
		const userDetails = await User.findOne({ email: req.user.email });

		if (userDetails.accountType !== "Student") {
			return res.status(401).json({
				success: false,
				message: "This is a Protected Route for Students",
			});
		}
		next();
	} catch (error) {
		return res
			.status(500)
			.json({ success: false, message: `User Role Can't be Verified` });
	}
};
exports.isAdmin = async (req, res, next) => {
	try {
		const userDetails = await User.findOne({ email: req.user.email });

		if (userDetails.accountType !== "Admin") {
			return res.status(401).json({
				success: false,
				message: "This is a Protected Route for Admin",
			});
		}
		next();
	} catch (error) {
		return res
			.status(500)
			.json({ success: false, message: `User Role Can't be Verified` });
	}
};
exports.isInstructor = async (req, res, next) => {
	try {
		const userDetails = await User.findOne({ email: req.user.email });
		if (userDetails.accountType !== "Instructor") {
			return res.status(401).json({
				success: false,
				message: "This is a Protected Route for Instructor",
			});
		}
		next();
	} catch (error) {
		return res
			.status(500)
			.json({ success: false, message: `User Role Can't be Verified` });
	}
};

// Being an instructor isn't enough to change a course: it has to be your own.
// Pass the IDs the route uses. They must all be sent, and must belong together:
// the lesson in the section, the section in the course, the course to this user.
exports.ownsCourse = (...idFields) => async (req, res, next) => {
	try {
		const ids = {};
		for (const field of idFields) {
			const id = req.body[field];
			// Only plain ID strings, so a query object like {"$ne": null} can't get in
			if (typeof id !== "string" || !mongoose.isValidObjectId(id)) {
				return res
					.status(400)
					.json({ success: false, message: `Missing or invalid ${field}` });
			}
			ids[field] = id;
		}

		const course = await Course.exists({
			instructor: req.user.id,
			...(ids.courseId && { _id: ids.courseId }),
			...(ids.sectionId && { courseContent: ids.sectionId }),
		});
		const lessonInSection =
			!ids.subSectionId ||
			(await Section.exists({
				_id: ids.sectionId,
				subSection: ids.subSectionId,
			}));

		if (!course || !lessonInSection) {
			return res.status(403).json({
				success: false,
				message: "You can only change your own course",
			});
		}
		next();
	} catch (error) {
		return res
			.status(500)
			.json({ success: false, message: "Could not check who owns this course" });
	}
};
