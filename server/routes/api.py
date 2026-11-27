# routes/api.py
from flask import jsonify, request, session
from . import api_bp
from firebase_client import get_patients, get_feature, get_feature_grouped, check_alleles, get_allele_data, get_data_given_alleles, get_all_allele_combinations
from variant import parse_allele as parse_variant, VariantParseError
from scoring import score_genotype, DESCRIPTIONS as SCORE_DESCRIPTIONS
import numpy as np

#: Tracked patients are held in a signed session cookie, which browsers limit to
#: roughly 4KB. Each entry serialises to a few hundred bytes, so this keeps the
#: list comfortably inside that budget.
MAX_TRACKED_PATIENTS = 12

# Get a dict of patients and their data filtered based on passed parameters
# Returns {"age": x, "allele_1": xxx, etc...}, {"age": x, "allele_1": xxx, etc...}, ...
@api_bp.route('/patients')
def read_patients():
    try:
        # takes in arguments (sex, severity, manifestation) *can be null
        sex = request.args.get('sex')
        severity = request.args.get('severity')
        manifestation = request.args.get('manifestation')
        
        # Debug message
        print(f"Received request with params: sex={sex}, severity={severity}, manifestation={manifestation}")
        
        # Returns a list of all patients in the database
        patients = get_patients()
        
        # Apply filters based on which parameters were provided
        if sex:
            # Convert sex to integer (1 for male, 0 for female)
            if sex == "Male":
                sex_value = 0
            elif sex == "Female":
                sex_value = 1
            else:
                return jsonify({'error': 'Invalid sex value'}), 400
            patients = [p for p in patients if p.get('sex') == sex_value]

        if severity:
            try:
                severity_value = int(severity)
            except ValueError:
                return jsonify({'error': 'Invalid severity value'}), 400
            patients = [p for p in patients if p.get('severity') == severity_value]

        if manifestation:
            # Get the manifestation's key
            manifestation_key = {
                'Diabetes Mellitus': 'dm',
                'Optic Atrophy': 'oa',
                'Diabetes Insipidus': 'di',
                'Hearing Loss': 'hl'
            }.get(manifestation)

            if manifestation_key:
                patients = [p for p in patients if p.get(manifestation_key) is not None]

        if not patients:
            return jsonify({'error': 'No patients found matching the criteria'}), 404
            
        return jsonify(patients)
    
    except Exception as e:
        return jsonify({'error': f'Server error: {str(e)}'}), 500

# Get the data associated with a specific manifestation
@api_bp.route('/data/<string:manifestation>')
def send_feature(manifestation):
    manifestation_list = get_feature(manifestation)
    if not manifestation_list:
        return jsonify({'error': f'Query failed for manifestation {manifestation}'}), 404
    
    return jsonify(manifestation_list), 200

# Retrieve statistics for a given manifestation for ONLY those patients that fit in the current subgroup defined by params
@api_bp.route('/stats/<string:manifestation>')
def get_stats(manifestation):
    try:
        sex = request.args.get('sex')
        severity = request.args.get('severity')
        manifestation2 = request.args.get('manifestation2')
        
        patients = get_patients()
        
        # apply selectors
        if sex:
            if sex == "Male":
                sex_value = 0
            elif sex == "Female":
                sex_value = 1
            else:
                return jsonify({'error': 'Invalid sex value'}), 400
            patients = [p for p in patients if p.get('sex') == sex_value]
            
        if severity:
            try:
                severity_value = int(severity)
            except ValueError:
                return jsonify({'error': 'Invalid severity value'}), 400
            patients = [p for p in patients if p.get('severity') == severity_value]

        # If manifestation2 is provided, calculate correlation stats
        if manifestation2:
            manifestation_key1 = manifestation  # The first manifestation is already the key
            manifestation_key2 = manifestation2  # The second manifestation is already the key
            
            # Get pairs of values where both manifestations are present
            pairs = [(p.get(manifestation_key1), p.get(manifestation_key2)) 
                    for p in patients 
                    if p.get(manifestation_key1) is not None and p.get(manifestation_key2) is not None]
            
            if not pairs:
                return jsonify({'error': 'No data found for the given manifestations'}), 404
                
            # Calculate correlation statistics
            x_values, y_values = zip(*pairs)
            correlation = np.corrcoef(x_values, y_values)[0, 1]
            
            # Calculate regression line
            slope, intercept = np.polyfit(x_values, y_values, 1)
            
            stats = {
                "Correlation Coefficient": round(float(correlation), 3),
                "Regression Slope": round(float(slope), 3),
                "Regression Intercept": round(float(intercept), 3),
                "Sample Size": len(pairs),
                f"{manifestation} Mean": round(float(np.mean(x_values)), 2),
                f"{manifestation2} Mean": round(float(np.mean(y_values)), 2),
                f"{manifestation} Std Dev": round(float(np.std(x_values)), 2),
                f"{manifestation2} Std Dev": round(float(np.std(y_values)), 2)
            }
            return jsonify(stats)
        
        # Original single manifestation stats logic
        if manifestation == 'all':
            all_values = []
            for patient in patients:
                for key in ['dm', 'oa', 'di', 'hl']:
                    if patient.get(key) is not None:
                        all_values.append(patient[key])
            manifestation_list = all_values
        else:
            # For specific feature, get values for that feature only
            manifestation_list = [p.get(manifestation) for p in patients if p.get(manifestation) is not None]
        
        if not manifestation_list:
            return jsonify({'error': f'No data found{" for all manifestations" if manifestation == "all" else f" for manifestation {manifestation}"} with the given filters'}), 404
            
        stats = calculate_stats(manifestation_list)
        return jsonify(stats)
        
    except Exception as e:
        print(f"Error in get_stats: {str(e)}")
        return jsonify({'error': f'Server error: {str(e)}'}), 500

# Retrive stats associated with a specific feature grouped by another feature
@api_bp.route('/relative-stats')
def get_relative_stats():
    value_feature = request.args.get('value')
    group_feature = request.args.get('group')
    feature_dict = get_feature_grouped(value_feature, group_feature)
    
    if not feature_dict:
        return jsonify({'error': f'Query failed for feature {value_feature} or {group_feature}'}), 404
    
    stats_dict = {
        group: calculate_stats(values)
        for group, values in feature_dict.items()
    }
    
    return jsonify(stats_dict)

# Check if the provided combination of alleles exists in db, if so, return the full data associated with that patient
@api_bp.route('/check_alleles')
def  check_allele_validity():
    allele1 = request.args.get('allele1')
    allele2 = request.args.get('allele2')

    is_valid = check_alleles(allele1, allele2)

    if not is_valid:
        return jsonify(None), 200
    
    full_allele_data = get_data_given_alleles(allele1, allele2)
    new_mut = {
        "allele1":     full_allele_data["allele_1"][0],
        "allele2":     full_allele_data["allele_2"][0],
        "inheritance": full_allele_data["inheritance"][0],
        "dm":          full_allele_data["dm"][0],
        "oa":          full_allele_data["oa"][0],
        "di":          full_allele_data["di"][0],
        "hl":          full_allele_data["hl"][0],
        'sex':         full_allele_data['sex'][0],
        'severity':    full_allele_data['severity'][0],
        # Matches --emphasis in the client's tokens.css. Was #ff0000, the
        # reserved critical-status color, which made a tracked patient read
        # as an error rather than a highlight.
        'color':       '#eb6834',
    }

    current = session.get('mutations', [])
    
    # Check if mutation with same allele1 and allele2 already exists
    # Normalize allele2 values for comparison (None, empty string, 'null' are equivalent)
    def normalize_allele2(val):
        if val is None or val == '' or val == 'null':
            return None
        return val
    
    new_allele2 = normalize_allele2(new_mut.get('allele2'))
    already_exists = any(
        m.get('allele1') == new_mut.get('allele1') and 
        normalize_allele2(m.get('allele2')) == new_allele2
        for m in current
    )
    
    if already_exists:
        return jsonify(None), 200

    # The tracking list lives in a signed session cookie, and browsers cap
    # cookies at about 4KB. Past that the cookie is silently dropped and the
    # whole list disappears, so refuse the addition with an explanation instead.
    if len(current) >= MAX_TRACKED_PATIENTS:
        return jsonify({
            'error': f'The tracking list holds at most {MAX_TRACKED_PATIENTS} '
                     'patients. Remove one before adding another.'
        }), 409

    current.append(new_mut)
    session['mutations'] = current
    return jsonify(new_mut)

# Retrieve a dict of all the values for allele_1 and allele_2
@api_bp.route('/get_alleles')
def get_alleles():
    allele_list = get_allele_data()
    return jsonify(allele_list)

# Retrieve all unique allele combinations (including cases where allele2 is None)
@api_bp.route('/get_all_allele_combinations')
def get_all_allele_combinations_endpoint():
    try:
        combinations = get_all_allele_combinations()
        return jsonify(combinations), 200
    except Exception as e:
        import traceback
        print(f"Error in get_all_allele_combinations_endpoint: {str(e)}")
        print(traceback.format_exc())
        return jsonify({'error': f'Server error: {str(e)}'}), 500

# Retrieve a list of all patient data - stored in session variable
@api_bp.route('/get_mutation_list')
def get_mutation_list():
    # Retrieve the list (or default to empty list)
    mutations = session.get('mutations', [])
    return jsonify(mutations), 200
    

# Local function for calculating stats based on a given list of patients
def calculate_stats(feature_list):
    if not feature_list:
        return {'error': f'Stats failed for feature'}
    # calculate stats
    mean = np.mean(feature_list)
    count = len(feature_list)
    std = np.std(feature_list)
    median = np.median(feature_list)
    q1 = np.quantile(feature_list, 0.25)
    q3 = np.quantile(feature_list, 0.75)
    minimum = np.min(feature_list)
    maximum = np.max(feature_list)

    # assemble into a JSON‑serializable dict
    stats = {
        "Count":               count,
        "Mean":                round(float(mean), 2),
        "Median":              round(float(median), 2),
        "Standard Deviation":  round(float(std), 2),
        "Minimum":             round(float(minimum), 2),
        "First Quartile":      round(float(q1), 2),
        "Third Quartile":      round(float(q3), 2),
        "Maximum":             round(float(maximum), 2)
    }
    return stats

# Removes mutation from the mutations session variable
@api_bp.route('/remove_mutation', methods=['POST'])
def remove_mutation():
    data = request.get_json() or {}
    allele1 = data.get('allele1')
    allele2 = data.get('allele2')
    

    # Filter out target
    current = session.get('mutations', [])
    new_list = [
        m for m in current
        if not (m.get('allele1') == allele1 and m.get('allele2') == allele2)
    ]
    session['mutations'] = new_list

    return jsonify({ 'success': True, 'mutations': new_list }), 200

# Update mutation name and color
@api_bp.route('/update_mutation', methods=['POST'])
def update_mutation():
    data = request.get_json() or {}
    allele1 = data.get('allele1')
    allele2 = data.get('allele2')
    name = data.get('name')
    color = data.get('color')
    
    if not allele1:
        return jsonify({'error': 'allele1 is required'}), 400
    
    # Find and update the mutation
    current = session.get('mutations', [])
    updated = False
    for m in current:
        if m.get('allele1') == allele1:
            # Handle allele2 matching (None, empty string, or actual value)
            m_allele2 = m.get('allele2')
            check_allele2 = allele2 if allele2 else None
            
            # Normalize for comparison
            if (m_allele2 is None or m_allele2 == '' or m_allele2 == 'null') and (check_allele2 is None or check_allele2 == '' or check_allele2 == 'null'):
                # Match - update this mutation
                if name is not None:
                    m['name'] = name
                if color is not None:
                    m['color'] = color
                updated = True
                break
            elif m_allele2 == check_allele2:
                # Match - update this mutation
                if name is not None:
                    m['name'] = name
                if color is not None:
                    m['color'] = color
                updated = True
                break
    
    if not updated:
        return jsonify({'error': 'Mutation not found'}), 404
    
    session['mutations'] = current
    return jsonify({ 'success': True, 'mutations': current }), 200

@api_bp.route('/score', methods=['GET'])
def get_score():
    """Score a genotype from two allele notations.

    Parsing and classification live in variant.py; the score table lives in
    scoring.py, transcribed from the Urano Lab severity write-up. This route
    only translates between HTTP and those modules.
    """
    m1 = request.args.get('m1')
    m2 = request.args.get('m2')

    if not m1 or not m2:
        return jsonify({
            "success": False,
            "score":   None,
            "error":   ("The severity classification is defined for two alleles. "
                        "Please enter values for both 'Mutation 1' and 'Mutation 2'.")
        }), 400

    alleles = {}
    for label, raw in (('Mutation 1', m1), ('Mutation 2', m2)):
        try:
            alleles[label] = parse_variant(raw)
        except VariantParseError as exc:
            return jsonify({
                "success": False,
                "score":   None,
                "error":   f"Could not interpret '{label}': {exc}"
            }), 400

    variant_1, variant_2 = alleles['Mutation 1'], alleles['Mutation 2']
    score, explanation = score_genotype(variant_1, variant_2)

    return jsonify({
        "success":     True,
        "score":       score,
        "explanation": explanation,
        "criteria":    SCORE_DESCRIPTIONS[score],
        "alleles": {
            "Mutation 1": variant_1.to_dict(),
            "Mutation 2": variant_2.to_dict(),
        },
        "warnings": [f'{label}: {w}'
                     for label, v in alleles.items() for w in v.warnings],
    })
